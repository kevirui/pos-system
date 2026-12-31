from typing import Literal, Optional
from pydantic import BaseModel, Field


# =============================================================================
# VERSIÓN PRINCIPAL (v1): Cobro Directo y Facturación Rápida por Monto (sin DB)
# =============================================================================

class CobroDirectoItem(BaseModel):
    descripcion: str = Field(default="Varios", max_length=120)
    monto: float = Field(..., gt=0)


class CobroDirectoCreate(BaseModel):
    tipo: Literal["X", "C"] = "X"
    monto: float = Field(..., gt=0, description="Monto total a cobrar/facturar")
    descripcion: str = Field(default="Varios", max_length=120)
    items: list[CobroDirectoItem] = Field(default_factory=list)
    metodo_pago: Literal["efectivo", "debito", "transferencia", "qr"] = "efectivo"
    cliente_doc_tipo: int = 99  # 99 = Consumidor Final, 96 = DNI, 80 = CUIT
    cliente_doc_nro: str = "0"
    imprimir: bool = True


class ComprobanteDirectoOut(BaseModel):
    tipo: Literal["X", "C"]
    punto_venta: int
    nro_comprobante: int
    total: float
    metodo_pago: str
    cae: Optional[str] = None
    cae_vencimiento: Optional[str] = None
    qr_arca: Optional[str] = None
    impreso: bool
    creado_en: str


class BateriaOut(BaseModel):
    disponible: bool
    porcentaje: int
    estado: str
    cargando: bool
    fuente: str


# =============================================================================
# VERSIÓN POSTERIOR (v2): Catálogo, Carrito WebSocket y Sesiones QR
# =============================================================================
# class ProductoOut(BaseModel):
#     id: int
#     codigo_barras: str
#     nombre: str
#     categoria: str
#     precio: float
#     stock: float
#     unidad: str
#
# class ProductoCreate(BaseModel):
#     codigo_barras: str = Field(..., min_length=1, max_length=64)
#     nombre: str = Field(..., min_length=1, max_length=160)
#     categoria: str = "Almacén"
#     precio: float = Field(..., ge=0)
#     stock: float = Field(default=0, ge=0)
#     unidad: str = "un"
#
# class CarritoItem(BaseModel):
#     producto_id: int
#     codigo_barras: str
#     nombre: str
#     precio_unitario: float
#     cantidad: float = Field(..., gt=0)
#     unidad: str = "un"
#     subtotal: float
#
# class CarritoEstado(BaseModel):
#     items: list[CarritoItem]
#     total: float
#     cantidad_total: float
#     clientes_moviles: int
#
# class VentaCreate(BaseModel):
#     tipo: Literal["X", "C"] = "X"
#     metodo_pago: Literal["efectivo", "debito", "transferencia", "qr"] = "efectivo"
#     cliente_doc_tipo: int = 99
#     cliente_doc_nro: str = "0"
#     imprimir: bool = True
#
# class VentaOut(BaseModel):
#     id: int
#     tipo: Literal["X", "C"]
#     punto_venta: int
#     nro_comprobante: int
#     total: float
#     metodo_pago: str
#     cae: Optional[str] = None
#     cae_vencimiento: Optional[str] = None
#     qr_arca: Optional[str] = None
#     estado_arca: str
#     impreso: bool
#     creado_en: str
#
# class SesionQROut(BaseModel):
#     token: str
#     ip_local: str
#     puerto: int
#     url_movil: str
#     expira_en: str
