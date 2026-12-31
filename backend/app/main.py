import logging
import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.database import get_db, get_next_comprobante_nro, init_db
from app.schemas import (
    BateriaOut,
    CarritoEstado,
    ProductoCreate,
    ProductoOut,
    SesionQROut,
    VentaCreate,
    VentaOut,
)
from app.services.arca_service import obtener_facturador_arca
from app.services.printer_service import obtener_impresora
from app.services.system_service import (
    detectar_ip_local,
    ejecutar_apagado_seguro,
    obtener_bateria,
)
from app.services.ws_manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("pos.main")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    logger.info(
        "POS Buen Día Capilla iniciado | DB=%s | IP LAN=%s",
        settings.db_absolute_path,
        detectar_ip_local(),
    )
    yield


app = FastAPI(
    title="Buen Día Capilla - POS Local-First",
    version="0.1.0",
    lifespan=lifespan,
)

# CORS habilitado para desarrollo (Vite en :5173) y celulares en red LAN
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


def _validar_token_qr(token: str) -> bool:
    if not token:
        return False
    ahora = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT token, expira_en FROM sesiones_qr
            WHERE token = ? AND activa = 1 AND expira_en >= ?
            """,
            (token, ahora),
        ).fetchone()
        if not row:
            return False
        conn.execute(
            "UPDATE sesiones_qr SET ultimo_uso = datetime('now', 'localtime') WHERE token = ?",
            (token,),
        )
        return True


# ---------------------------------------------------------------------------
# Endpoints de Sistema y Hardware (Batería, Red, Apagado Seguro)
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "app": "Buen Día Capilla POS",
        "ip_local": detectar_ip_local(),
    }


@app.get("/api/bateria", response_model=BateriaOut)
def api_bateria() -> dict[str, Any]:
    return obtener_bateria()


@app.post("/api/sistema/apagar")
def api_apagar_sistema(request: Request) -> dict[str, Any]:
    if not _es_localhost(request):
        raise HTTPException(
            status_code=403,
            detail="El apagado del sistema solo puede ejecutarse desde la caja local (localhost).",
        )
    return ejecutar_apagado_seguro()


@app.get("/api/red/ip")
def api_ip_local() -> dict[str, Any]:
    ip = detectar_ip_local()
    return {"ip_local": ip, "puerto": settings.pos_port}


# ---------------------------------------------------------------------------
# Sesiones QR para vincular celulares (Companion)
# ---------------------------------------------------------------------------

@app.post("/api/qr/sesion", response_model=SesionQROut)
def api_crear_sesion_qr() -> dict[str, Any]:
    ip = detectar_ip_local()
    token = secrets.token_urlsafe(16)
    expira = (datetime.now() + timedelta(hours=settings.qr_session_ttl_hours)).strftime(
        "%Y-%m-%d %H:%M:%S"
    )
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO sesiones_qr (token, ip_servidor, activa, expira_en)
            VALUES (?, ?, 1, ?)
            """,
            (token, ip, expira),
        )
    url_movil = f"http://{ip}:{settings.pos_port}/movil?token={token}"
    return {
        "token": token,
        "ip_local": ip,
        "puerto": settings.pos_port,
        "url_movil": url_movil,
        "expira_en": expira,
    }


@app.get("/api/qr/validar/{token}")
def api_validar_sesion_qr(token: str) -> dict[str, Any]:
    valido = _validar_token_qr(token)
    if not valido:
        raise HTTPException(status_code=401, detail="Sesión QR inválida o expirada.")
    return {"valido": True, "token": token}


# ---------------------------------------------------------------------------
# Productos y Catálogo
# ---------------------------------------------------------------------------

@app.get("/api/productos", response_model=list[ProductoOut])
def api_listar_productos(
    q: Optional[str] = Query(default=None, description="Buscar por nombre o código de barras"),
    codigo_barras: Optional[str] = Query(default=None, description="Búsqueda exacta por código"),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[dict[str, Any]]:
    with get_db() as conn:
        if codigo_barras:
            rows = conn.execute(
                """
                SELECT id, codigo_barras, nombre, categoria, precio, stock, unidad
                FROM productos
                WHERE activo = 1 AND codigo_barras = ?
                LIMIT 1
                """,
                (codigo_barras.strip(),),
            ).fetchall()
        elif q and q.strip():
            like = f"%{q.strip()}%"
            rows = conn.execute(
                """
                SELECT id, codigo_barras, nombre, categoria, precio, stock, unidad
                FROM productos
                WHERE activo = 1 AND (nombre LIKE ? OR codigo_barras LIKE ? OR categoria LIKE ?)
                ORDER BY
                    CASE WHEN codigo_barras = ? THEN 0 ELSE 1 END,
                    nombre ASC
                LIMIT ?
                """,
                (like, like, like, q.strip(), limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, codigo_barras, nombre, categoria, precio, stock, unidad
                FROM productos
                WHERE activo = 1
                ORDER BY nombre ASC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/productos", response_model=ProductoOut, status_code=201)
def api_crear_producto(payload: ProductoCreate) -> dict[str, Any]:
    with get_db() as conn:
        try:
            cur = conn.execute(
                """
                INSERT INTO productos (codigo_barras, nombre, categoria, precio, stock, unidad)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.codigo_barras.strip(),
                    payload.nombre.strip(),
                    payload.categoria.strip(),
                    payload.precio,
                    payload.stock,
                    payload.unidad.strip(),
                ),
            )
            row = conn.execute(
                "SELECT id, codigo_barras, nombre, categoria, precio, stock, unidad FROM productos WHERE id = ?",
                (cur.lastrowid,),
            ).fetchone()
            return dict(row)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"No se pudo crear el producto: {exc}")


# ---------------------------------------------------------------------------
# Carrito y Ventas (Comprobante X / Factura C ARCA)
# ---------------------------------------------------------------------------

@app.get("/api/carrito", response_model=CarritoEstado)
def api_estado_carrito() -> dict[str, Any]:
    return ws_manager.obtener_estado()


@app.post("/api/ventas", response_model=VentaOut, status_code=201)
async def api_crear_venta(payload: VentaCreate) -> dict[str, Any]:
    carrito = ws_manager.obtener_estado()
    items = carrito["items"]
    if not items:
        raise HTTPException(status_code=400, detail="El carrito está vacío.")

    total = float(carrito["total"])
    pv = settings.arca_punto_venta
    cae: Optional[str] = None
    cae_vto: Optional[str] = None
    qr_arca: Optional[str] = None
    estado_arca = "offline"

    with get_db() as conn:
        nro_comprobante = get_next_comprobante_nro(conn, payload.tipo, pv)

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
            estado_arca = res_arca.estado

        cur = conn.execute(
            """
            INSERT INTO ventas (
                tipo, punto_venta, nro_comprobante, total, metodo_pago,
                cliente_doc_tipo, cliente_doc_nro, cae, cae_vencimiento, qr_arca, estado_arca
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.tipo,
                pv,
                nro_comprobante,
                total,
                payload.metodo_pago,
                payload.cliente_doc_tipo,
                payload.cliente_doc_nro,
                cae,
                cae_vto,
                qr_arca,
                estado_arca,
            ),
        )
        venta_id = int(cur.lastrowid)

        items_db = []
        for it in items:
            conn.execute(
                """
                INSERT INTO venta_items (
                    venta_id, producto_id, codigo_barras, nombre_producto,
                    cantidad, precio_unitario, subtotal
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    venta_id,
                    it["producto_id"],
                    it["codigo_barras"],
                    it["nombre"],
                    it["cantidad"],
                    it["precio_unitario"],
                    it["subtotal"],
                ),
            )
            conn.execute(
                """
                UPDATE productos
                SET stock = MAX(0, stock - ?), actualizado_en = datetime('now', 'localtime')
                WHERE id = ?
                """,
                (it["cantidad"], it["producto_id"]),
            )
            items_db.append(
                {
                    "nombre_producto": it["nombre"],
                    "cantidad": it["cantidad"],
                    "precio_unitario": it["precio_unitario"],
                    "subtotal": it["subtotal"],
                }
            )

        venta_row = dict(
            conn.execute("SELECT * FROM ventas WHERE id = ?", (venta_id,)).fetchone()
        )

        impreso = False
        if payload.imprimir:
            impresora = obtener_impresora()
            impreso = impresora.imprimir_venta(venta_row, items_db)
            conn.execute("UPDATE ventas SET impreso = ? WHERE id = ?", (1 if impreso else 0, venta_id))
            venta_row["impreso"] = impreso

    venta_out = {
        "id": venta_row["id"],
        "tipo": venta_row["tipo"],
        "punto_venta": venta_row["punto_venta"],
        "nro_comprobante": venta_row["nro_comprobante"],
        "total": venta_row["total"],
        "metodo_pago": venta_row["metodo_pago"],
        "cae": venta_row["cae"],
        "cae_vencimiento": venta_row["cae_vencimiento"],
        "qr_arca": venta_row["qr_arca"],
        "estado_arca": venta_row["estado_arca"],
        "impreso": bool(venta_row["impreso"]),
        "creado_en": venta_row["creado_en"],
    }

    await ws_manager.vaciar_carrito(evento="venta_completada", venta=venta_out)
    return venta_out


@app.get("/api/ventas", response_model=list[VentaOut])
def api_listar_ventas(limit: int = Query(default=20, ge=1, le=100)) -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, tipo, punto_venta, nro_comprobante, total, metodo_pago,
                   cae, cae_vencimiento, qr_arca, estado_arca, impreso, creado_en
            FROM ventas
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    res = []
    for r in rows:
        d = dict(r)
        d["impreso"] = bool(d["impreso"])
        res.append(d)
    return res


# ---------------------------------------------------------------------------
# WebSocket en tiempo real: sincronización de carrito Caja <-> Celulares
# ---------------------------------------------------------------------------

@app.websocket("/ws/carrito")
async def ws_carrito(
    websocket: WebSocket,
    rol: str = Query(default="desktop"),
    token: str = Query(default=""),
):
    if rol == "movil" and not _validar_token_qr(token):
        await websocket.close(code=4001, reason="Token QR inválido o expirado")
        return

    cliente = await ws_manager.conectar(websocket, rol=rol, token=token)
    try:
        while True:
            msg = await websocket.receive_json()
            accion = msg.get("action")

            if accion == "add_item":
                pid = int(msg["producto_id"])
                cantidad = float(msg.get("cantidad", 1))
                with get_db() as conn:
                    row = conn.execute(
                        "SELECT id, codigo_barras, nombre, precio, unidad FROM productos WHERE id = ? AND activo = 1",
                        (pid,),
                    ).fetchone()
                if row:
                    await ws_manager.agregar_producto(dict(row), cantidad=cantidad)
                else:
                    await websocket.send_json({"type": "error", "mensaje": "Producto no encontrado"})

            elif accion == "add_by_barcode":
                codigo = str(msg.get("codigo_barras", "")).strip()
                cantidad = float(msg.get("cantidad", 1))
                with get_db() as conn:
                    row = conn.execute(
                        "SELECT id, codigo_barras, nombre, precio, unidad FROM productos WHERE codigo_barras = ? AND activo = 1",
                        (codigo,),
                    ).fetchone()
                if row:
                    await ws_manager.agregar_producto(dict(row), cantidad=cantidad)
                else:
                    await websocket.send_json(
                        {"type": "error", "mensaje": f"Código no encontrado: {codigo}"}
                    )

            elif accion == "update_qty":
                pid = int(msg["producto_id"])
                cantidad = float(msg["cantidad"])
                await ws_manager.actualizar_cantidad(pid, cantidad)

            elif accion == "remove_item":
                pid = int(msg["producto_id"])
                await ws_manager.quitar_producto(pid)

            elif accion == "clear_cart":
                await ws_manager.vaciar_carrito()

            elif accion == "ping":
                await websocket.send_json({"type": "pong"})

    except WebSocketDisconnect:
        await ws_manager.desconectar(cliente)
    except Exception as exc:
        logger.warning("WebSocket cerrado por error: %s", exc)
        await ws_manager.desconectar(cliente)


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
            content={
                "detail": "Frontend no compilado aún. Ejecuta `cd frontend && npm install && npm run build`."
            },
        )

    candidate = dist_dir / full_path
    if full_path and candidate.is_file():
        return FileResponse(str(candidate))
    return FileResponse(str(index_file))
