import glob
import logging
import os
import socket
import subprocess
from pathlib import Path
from typing import Any

from app.config import settings

logger = logging.getLogger("pos.system")


def obtener_bateria() -> dict[str, Any]:
    """
    Lee /sys/class/power_supply/BAT* en Debian/Linux.
    Si corre en PC de escritorio, Windows o entorno sin batería, retorna fallback seguro.
    """
    bat_paths = sorted(glob.glob("/sys/class/power_supply/BAT*"))
    for bat_dir in bat_paths:
        cap_file = Path(bat_dir) / "capacity"
        status_file = Path(bat_dir) / "status"
        if cap_file.exists():
            try:
                porcentaje = int(cap_file.read_text(encoding="utf-8").strip())
                porcentaje = max(0, min(100, porcentaje))
                estado_raw = (
                    status_file.read_text(encoding="utf-8").strip()
                    if status_file.exists()
                    else "Unknown"
                )
                cargando = estado_raw.lower() in {"charging", "full", "not charging"}
                return {
                    "disponible": True,
                    "porcentaje": porcentaje,
                    "estado": estado_raw,
                    "cargando": cargando,
                    "fuente": Path(bat_dir).name,
                }
            except (OSError, ValueError) as exc:
                logger.warning("Error leyendo batería en %s: %s", bat_dir, exc)

    return {
        "disponible": False,
        "porcentaje": 100,
        "estado": "AC / Sin batería",
        "cargando": True,
        "fuente": "fallback",
    }


def detectar_ip_local() -> str:
    """
    Detecta la IP LAN de la netbook en Debian 13 sin requerir salida a internet.
    1) Intenta ruta UDP local (no envía paquetes).
    2) Fallback a `hostname -I` en Linux.
    3) Último recurso: 127.0.0.1.
    """
    for target in ("192.168.1.1", "10.0.0.1", "8.8.8.8"):
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.connect((target, 80))
            ip = sock.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
        except OSError:
            continue
        finally:
            sock.close()

    try:
        out = subprocess.check_output(
            ["hostname", "-I"], stderr=subprocess.DEVNULL, text=True, timeout=1.5
        ).strip()
        for candidate in out.split():
            if "." in candidate and not candidate.startswith("127."):
                return candidate
    except Exception:
        pass

    return "127.0.0.1"


def ejecutar_apagado_seguro() -> dict[str, Any]:
    """
    Ejecuta /usr/local/bin/apagar-pos para cerrar Chromium kiosk, reproducir el video
    de cierre con mpv y apagar el equipo de forma segura.
    """
    script_path = Path(settings.pos_shutdown_script)
    if not script_path.exists():
        logger.warning("Script de apagado no encontrado (%s). Modo desarrollo.", script_path)
        return {
            "ok": False,
            "modo": "desarrollo",
            "mensaje": f"Script no encontrado en {script_path} (entorno de desarrollo).",
        }

    if not os.access(script_path, os.X_OK):
        logger.error("Script de apagado sin permisos de ejecución: %s", script_path)
        return {
            "ok": False,
            "modo": "error_permisos",
            "mensaje": f"Sin permisos de ejecución sobre {script_path}.",
        }

    # Se lanza desacoplado para que FastAPI responda al frontend antes del cierre.
    subprocess.Popen(
        [str(script_path)],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    return {
        "ok": True,
        "modo": "produccion",
        "mensaje": "Secuencia de apagado seguro iniciada.",
    }
