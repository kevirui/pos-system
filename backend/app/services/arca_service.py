import base64
import json
import random
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timedelta

from app.config import settings


@dataclass
class ResultadoFacturaC:
    cae: str
    cae_vencimiento: str
    punto_venta: int
    nro_comprobante: int
    qr_arca: str
    estado: str


class FacturadorARCABase(ABC):
    """
    Interfaz abstracta para facturación electrónica ARCA / AFIP (WSAA + WSFEv1).
    Permite reemplazar el stub por la integración real sin tocar los endpoints del POS.
    """

    @abstractmethod
    def emitir_factura_c(
        self,
        total: float,
        nro_comprobante_local: int,
        doc_tipo: int = 99,
        doc_nro: str = "0",
    ) -> ResultadoFacturaC:
        """Solicita CAE para Factura C (tipoCbte = 11) y construye el QR oficial."""


class FacturadorARCAStub(FacturadorARCABase):
    """
    Implementación Stub local para desarrollo y pruebas offline.
    Genera un CAE simulado y el enlace oficial QR en formato JSON Base64 según RG ARCA/AFIP.
    """

    def emitir_factura_c(
        self,
        total: float,
        nro_comprobante_local: int,
        doc_tipo: int = 99,
        doc_nro: str = "0",
    ) -> ResultadoFacturaC:
        hoy = datetime.now()
        vto = hoy + timedelta(days=10)
        cae_simulado = f"74{hoy.strftime('%y%m%d')}{random.randint(100000, 999999)}"
        pv = settings.arca_punto_venta

        # Estructura oficial del código QR de AFIP / ARCA (versión 1)
        qr_payload = {
            "ver": 1,
            "fecha": hoy.strftime("%Y-%m-%d"),
            "cuit": int(settings.arca_cuit) if settings.arca_cuit.isdigit() else 20000000001,
            "ptoVta": pv,
            "tipoCmp": 11,  # 11 = Factura C
            "nroCmp": nro_comprobante_local,
            "importe": round(float(total), 2),
            "moneda": "PES",
            "ctz": 1,
            "tipoDocRec": doc_tipo,
            "nroDocRec": int(doc_nro) if str(doc_nro).isdigit() else 0,
            "tipoCodAut": "E",
            "codAut": int(cae_simulado),
        }
        encoded = base64.b64encode(
            json.dumps(qr_payload, separators=(",", ":")).encode("utf-8")
        ).decode("ascii")
        qr_url = f"https://www.afip.gob.ar/fe/qr/?p={encoded}"

        return ResultadoFacturaC(
            cae=cae_simulado,
            cae_vencimiento=vto.strftime("%Y-%m-%d"),
            punto_venta=pv,
            nro_comprobante=nro_comprobante_local,
            qr_arca=qr_url,
            estado="stub_aprobado",
        )


def obtener_facturador_arca() -> FacturadorARCABase:
    # En el futuro, cuando ARCA_MODO sea 'homologacion' o 'produccion',
    # aquí se instanciará el cliente WSAA/WSFEv1 con settings.arca_cert_path y settings.arca_key_path.
    return FacturadorARCAStub()
