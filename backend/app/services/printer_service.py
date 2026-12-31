import logging
import socket
import subprocess
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

from app.config import REPO_ROOT, settings

logger = logging.getLogger("pos.printer")

# Comandos básicos ESC/POS
ESC = b"\x1b"
GS = b"\x1d"
CMD_INIT = ESC + b"@"
CMD_ALIGN_LEFT = ESC + b"a\x00"
CMD_ALIGN_CENTER = ESC + b"a\x01"
CMD_ALIGN_RIGHT = ESC + b"a\x02"
CMD_BOLD_ON = ESC + b"E\x01"
CMD_BOLD_OFF = ESC + b"E\x00"
CMD_DOUBLE_HEIGHT_ON = GS + b"!\x10"
CMD_NORMAL_SIZE = GS + b"!\x00"
CMD_CUT_PARTIAL = GS + b"V\x42\x00"


def _limpiar_ascii(texto: str) -> bytes:
    """Convierte texto UTF-8 a CP850/Latin1 seguro para impresoras térmicas genéricas."""
    return texto.encode("cp850", errors="replace")


def generar_logo_escpos(max_width: int = 240) -> bytes:
    """
    Convierte el logo a bitmap raster 1-bit ESC/POS (`GS v 0`) para impresoras térmicas.
    - Las térmicas ESC/POS estándar son monocromáticas; si Pillow no está instalado, retorna b"".
    - Para impresoras a color (navegador/PDF/CUPS gráfico), la UI usa BrandLogo en modo 'auto' (full color).
    """
    if not settings.pos_printer_logo_enabled:
        return b""

    candidatos = [
        REPO_ROOT / "frontend" / "dist" / "assets" / "logo.png",
        REPO_ROOT / "frontend" / "public" / "assets" / "logo.png",
    ]
    logo_path: Path | None = next((p for p in candidatos if p.is_file()), None)
    if not logo_path:
        return b""

    try:
        from PIL import Image  # Dependencia opcional en Debian/netbook

        img = Image.open(logo_path).convert("L")
        w, h = img.size
        if w > max_width:
            ratio = max_width / float(w)
            w = max_width
            h = max(1, int(h * ratio))
            img = img.resize((w, h), Image.Resampling.LANCZOS)

        # El ancho en bytes para GS v 0 debe ser múltiplo de 8 píxeles
        w_bytes = (w + 7) // 8
        w_padded = w_bytes * 8
        if w_padded != w:
            padded = Image.new("L", (w_padded, h), 255)
            padded.paste(img, (0, 0))
            img = padded

        bw = img.convert("1")  # Floyd-Steinberg dithering automático
        pixels = bw.load()
        raster = bytearray()
        for y in range(h):
            for bx in range(w_bytes):
                byte = 0
                for bit in range(8):
                    px = pixels[bx * 8 + bit, y]
                    if px == 0:  # Negro = imprimir punto térmico
                        byte |= 1 << (7 - bit)
                raster.append(byte)

        xL, xH = w_bytes & 0xFF, (w_bytes >> 8) & 0xFF
        yL, yH = h & 0xFF, (h >> 8) & 0xFF
        return CMD_ALIGN_CENTER + GS + b"v0\x00" + bytes([xL, xH, yL, yH]) + bytes(raster) + b"\n"
    except Exception as exc:
        logger.debug("Logo ESC/POS omitido (fallback texto): %s", exc)
        return b""


def generar_ticket_escpos(venta: dict[str, Any], items: list[dict[str, Any]]) -> bytes:
    """Genera el payload crudo ESC/POS (ancho 32 cols / 58mm compatible 80mm)."""
    buf = bytearray()
    buf += CMD_INIT
    buf += generar_logo_escpos()
    buf += CMD_ALIGN_CENTER + CMD_BOLD_ON + CMD_DOUBLE_HEIGHT_ON
    buf += _limpiar_ascii("BUEN DIA CAPILLA\n")
    buf += CMD_NORMAL_SIZE + CMD_BOLD_OFF
    buf += _limpiar_ascii("Despensa - Capilla del Monte\n")
    buf += _limpiar_ascii("-" * 32 + "\n")

    tipo = venta["tipo"]
    titulo = "FACTURA C (ELECTRONICA)" if tipo == "C" else "COMPROBANTE X (NO FISCAL)"
    nro_fmt = f"{venta['punto_venta']:04d}-{venta['nro_comprobante']:08d}"

    buf += CMD_BOLD_ON + _limpiar_ascii(f"{titulo}\n") + CMD_BOLD_OFF
    buf += _limpiar_ascii(f"Nro: {nro_fmt}\n")
    buf += _limpiar_ascii(f"Fecha: {venta['creado_en']}\n")
    buf += _limpiar_ascii(f"Pago: {venta['metodo_pago'].upper()}\n")
    buf += _limpiar_ascii("-" * 32 + "\n")

    buf += CMD_ALIGN_LEFT
    for it in items:
        nombre = str(it["nombre_producto"])[:22]
        cant = it["cantidad"]
        cant_str = f"{int(cant)}" if float(cant).is_integer() else f"{cant:.2f}"
        precio = it["precio_unitario"]
        sub = it["subtotal"]
        buf += _limpiar_ascii(f"{nombre}\n")
        linea_monto = f" {cant_str} x ${precio:,.2f}"
        sub_str = f"${sub:,.2f}"
        espacios = max(1, 32 - len(linea_monto) - len(sub_str))
        buf += _limpiar_ascii(f"{linea_monto}{' ' * espacios}{sub_str}\n")

    buf += _limpiar_ascii("-" * 32 + "\n")
    buf += CMD_ALIGN_RIGHT + CMD_BOLD_ON + CMD_DOUBLE_HEIGHT_ON
    buf += _limpiar_ascii(f"TOTAL: ${venta['total']:,.2f}\n")
    buf += CMD_NORMAL_SIZE + CMD_BOLD_OFF

    if tipo == "C" and venta.get("cae"):
        buf += CMD_ALIGN_CENTER
        buf += _limpiar_ascii("-" * 32 + "\n")
        buf += _limpiar_ascii(f"CAE: {venta['cae']}\n")
        buf += _limpiar_ascii(f"Vto CAE: {venta.get('cae_vencimiento', '')}\n")
        if venta.get("qr_arca"):
            buf += _limpiar_ascii("QR ARCA: Ver comprobante digital\n")

    buf += CMD_ALIGN_CENTER
    buf += _limpiar_ascii("\nGracias por su compra!\n\n\n")
    buf += CMD_CUT_PARTIAL
    return bytes(buf)


class ImpresoraTermicaBase(ABC):
    @abstractmethod
    def enviar_raw(self, payload: bytes) -> bool:
        """Envía bytes crudos ESC/POS al dispositivo de impresión."""

    def imprimir_venta(self, venta: dict[str, Any], items: list[dict[str, Any]]) -> bool:
        payload = generar_ticket_escpos(venta, items)
        return self.enviar_raw(payload)


class ImpresoraMock(ImpresoraTermicaBase):
    """Driver por defecto para desarrollo: registra el ticket en logs."""

    def enviar_raw(self, payload: bytes) -> bool:
        logger.info("[IMPRESORA MOCK] Ticket ESC/POS generado (%d bytes).", len(payload))
        return True


class ImpresoraUSB(ImpresoraTermicaBase):
    """Impresión directa por dispositivo Linux (/dev/usb/lp0). Requiere usuario en grupo lp."""

    def __init__(self, device_path: str) -> None:
        self.device_path = device_path

    def enviar_raw(self, payload: bytes) -> bool:
        try:
            with open(self.device_path, "wb") as dev:
                dev.write(payload)
                dev.flush()
            return True
        except OSError as exc:
            logger.error("Error imprimiendo por USB (%s): %s", self.device_path, exc)
            return False


class ImpresoraCUPS(ImpresoraTermicaBase):
    """Impresión RAW vía CUPS (`lp -d <nombre> -o raw`)."""

    def __init__(self, printer_name: str) -> None:
        self.printer_name = printer_name

    def enviar_raw(self, payload: bytes) -> bool:
        try:
            proc = subprocess.run(
                ["lp", "-d", self.printer_name, "-o", "raw"],
                input=payload,
                capture_output=True,
                timeout=5,
                check=False,
            )
            if proc.returncode != 0:
                logger.error("CUPS falló: %s", proc.stderr.decode(errors="replace"))
                return False
            return True
        except Exception as exc:
            logger.error("Error invocando CUPS: %s", exc)
            return False


class ImpresoraRed(ImpresoraTermicaBase):
    """Impresión ESC/POS por socket TCP/IP (puerto estándar 9100)."""

    def __init__(self, host: str, port: int = 9100) -> None:
        self.host = host
        self.port = port

    def enviar_raw(self, payload: bytes) -> bool:
        try:
            with socket.create_connection((self.host, self.port), timeout=4) as sock:
                sock.sendall(payload)
            return True
        except OSError as exc:
            logger.error("Error imprimiendo por red (%s:%d): %s", self.host, self.port, exc)
            return False


def obtener_impresora() -> ImpresoraTermicaBase:
    driver = settings.pos_printer_driver.lower().strip()
    if driver == "usb":
        return ImpresoraUSB(settings.pos_printer_usb_device)
    if driver == "cups":
        return ImpresoraCUPS(settings.pos_printer_cups_name)
    if driver == "network":
        return ImpresoraRed(settings.pos_printer_net_host, settings.pos_printer_net_port)
    return ImpresoraMock()
