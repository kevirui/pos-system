import logging
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.schemas import BateriaOut, CobroDirectoCreate, ComprobanteDirectoOut
from app.services.arca_service import obtener_facturador_arca
from app.services.printer_service import obtener_impresora
from app.services.system_service import (
    detectar_ip_local,
    ejecutar_apagado_seguro,
    obtener_bateria,
)

# === VERSIÓN POSTERIOR (v2): Base de datos SQLite, Catálogo, QR y WebSockets ===
# import secrets
# from datetime import timedelta
# from fastapi import Query, WebSocket, WebSocketDisconnect
# from app.database import get_db, get_next_comprobante_nro, init_db
# from app.schemas import CarritoEstado, ProductoCreate, ProductoOut, SesionQROut, VentaCreate, VentaOut
# from app.services.ws_manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("pos.main")

# Contadores en memoria para v1 (sin dependencia de base de datos local)
_contadores_comprobante: dict[str, int] = {"X": 0, "C": 0}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # === VERSIÓN POSTERIOR (v2): Inicializar SQLite WAL ===
    # init_db()
    logger.info(
        "POS Buen Día Capilla (v1 Cobro Directo) iniciado | IP LAN=%s",
        detectar_ip_local(),
    )
    yield


app = FastAPI(
    title="Buen Día Capilla — POS",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _es_localhost(request: Request) -> bool:
    host = request.client.host if request.client else ""
    return host in {"127.0.0.1", "::1", "localhost"}


# ---------------------------------------------------------------------------
# Endpoints de Sistema y Hardware (Batería y Apagado Seguro)
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "app": "Buen Día Capilla POS",
        "version": "v1-cobro-directo",
    }


@app.get("/api/bateria", response_model=BateriaOut)
def api_bateria() -> dict[str, Any]:
    return obtener_bateria()


@app.post("/api/sistema/apagar")
def api_apagar_sistema(request: Request) -> dict[str, Any]:
    if not _es_localhost(request):
        raise HTTPException(
            status_code=403,
            detail="El apagado solo puede ejecutarse desde la caja local.",
        )
    return ejecutar_apagado_seguro()


# ---------------------------------------------------------------------------
# VERSIÓN PRINCIPAL (v1): Cobro Directo y Facturación ARCA sin Base de Datos
# ---------------------------------------------------------------------------

@app.post("/api/cobro-directo", response_model=ComprobanteDirectoOut, status_code=201)
def api_cobro_directo(payload: CobroDirectoCreate) -> dict[str, Any]:
    """
    Emite un Comprobante X o una Factura C (ARCA/AFIP) ingresando únicamente el monto,
    sin pasar por base de datos de productos ni carrito persistido.
    """
    pv = settings.arca_punto_venta
    _contadores_comprobante[payload.tipo] += 1
    nro_comprobante = _contadores_comprobante[payload.tipo]

    items_ticket: list[dict[str, Any]]
    if payload.items:
        total = round(sum(it.monto for it in payload.items), 2)
        items_ticket = [
            {
                "nombre_producto": (it.descripcion or "Varios").strip(),
                "cantidad": 1,
                "precio_unitario": round(it.monto, 2),
                "subtotal": round(it.monto, 2),
            }
            for it in payload.items
        ]
    else:
        total = round(payload.monto, 2)
        items_ticket = [
            {
                "nombre_producto": (payload.descripcion or "Varios").strip(),
                "cantidad": 1,
                "precio_unitario": total,
                "subtotal": total,
            }
        ]

    if total <= 0:
        raise HTTPException(status_code=400, detail="El monto debe ser mayor a cero.")

    cae: Optional[str] = None
    cae_vto: Optional[str] = None
    qr_arca: Optional[str] = None

    if payload.tipo == "C":
        facturador = obtener_facturador_arca()
        res_arca = facturador.emitir_factura_c(
            total=total,
            nro_comprobante_local=nro_comprobante,
            doc_tipo=payload.cliente_doc_tipo,
            doc_nro=payload.cliente_doc_nro,
        )
        cae = res_arca.cae
        cae_vto = res_arca.cae_vencimiento
        qr_arca = res_arca.qr_arca
        nro_comprobante = res_arca.nro_comprobante

    creado_en = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    venta_ticket = {
        "tipo": payload.tipo,
        "punto_venta": pv,
        "nro_comprobante": nro_comprobante,
        "total": total,
        "metodo_pago": payload.metodo_pago,
        "cae": cae,
        "cae_vencimiento": cae_vto,
        "qr_arca": qr_arca,
        "creado_en": creado_en,
    }

    impreso = False
    if payload.imprimir:
        impresora = obtener_impresora()
        impreso = impresora.imprimir_venta(venta_ticket, items_ticket)

    return {
        "tipo": payload.tipo,
        "punto_venta": pv,
        "nro_comprobante": nro_comprobante,
        "total": total,
        "metodo_pago": payload.metodo_pago,
        "cae": cae,
        "cae_vencimiento": cae_vto,
        "qr_arca": qr_arca,
        "impreso": impreso,
        "creado_en": creado_en,
    }


# =============================================================================
# VERSIÓN POSTERIOR (v2): Catálogo SQLite, Sesiones QR, Carrito y WebSockets
# =============================================================================
#
# def _validar_token_qr(token: str) -> bool:
#     if not token:
#         return False
#     ahora = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
#     with get_db() as conn:
#         row = conn.execute(
#             "SELECT token FROM sesiones_qr WHERE token = ? AND activa = 1 AND expira_en >= ?",
#             (token, ahora),
#         ).fetchone()
#         if not row:
#             return False
#         conn.execute(
#             "UPDATE sesiones_qr SET ultimo_uso = datetime('now', 'localtime') WHERE token = ?",
#             (token,),
#         )
#         return True
#
# @app.get("/api/red/ip")
# def api_ip_local() -> dict[str, Any]:
#     return {"ip_local": detectar_ip_local(), "puerto": settings.pos_port}
#
# @app.post("/api/qr/sesion", response_model=SesionQROut)
# def api_crear_sesion_qr() -> dict[str, Any]:
#     ip = detectar_ip_local()
#     token = secrets.token_urlsafe(16)
#     expira = (datetime.now() + timedelta(hours=settings.qr_session_ttl_hours)).strftime("%Y-%m-%d %H:%M:%S")
#     with get_db() as conn:
#         conn.execute(
#             "INSERT INTO sesiones_qr (token, ip_servidor, activa, expira_en) VALUES (?, ?, 1, ?)",
#             (token, ip, expira),
#         )
#     return {
#         "token": token,
#         "ip_local": ip,
#         "puerto": settings.pos_port,
#         "url_movil": f"http://{ip}:{settings.pos_port}/movil?token={token}",
#         "expira_en": expira,
#     }
#
# @app.get("/api/productos", response_model=list[ProductoOut])
# def api_listar_productos(q: Optional[str] = None, limit: int = 50): ...
#
# @app.post("/api/productos", response_model=ProductoOut, status_code=201)
# def api_crear_producto(payload: ProductoCreate): ...
#
# @app.post("/api/ventas", response_model=VentaOut, status_code=201)
# async def api_crear_venta(payload: VentaCreate): ...
#
# @app.websocket("/ws/carrito")
# async def ws_carrito(websocket: WebSocket, rol: str = "desktop", token: str = ""): ...


# ---------------------------------------------------------------------------
# Servir Frontend Compilado (frontend/dist) desde el mismo puerto 8000
# ---------------------------------------------------------------------------

dist_dir = settings.frontend_dist_dir
if (dist_dir / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(dist_dir / "assets")), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/") or full_path.startswith("ws/"):
        return JSONResponse(status_code=404, content={"detail": "Ruta no encontrada"})

    index_file = dist_dir / "index.html"
    if not index_file.exists():
        return JSONResponse(
            status_code=503,
            content={"detail": "Frontend no compilado aún."},
        )

    candidate = dist_dir / full_path
    if full_path and candidate.is_file():
        return FileResponse(str(candidate))
    return FileResponse(str(index_file))
