import asyncio
import logging
from dataclasses import dataclass
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger("pos.ws")


@dataclass
class ClienteWS:
    websocket: WebSocket
    rol: str  # "desktop" | "movil"
    token: str = ""


class CarritoWSManager:
    """
    Mantiene el carrito activo en memoria y sincroniza en tiempo real
    entre la Caja (netbook) y uno o más celulares vinculados por QR.
    """

    def __init__(self) -> None:
        self._clientes: list[ClienteWS] = []
        self._items: dict[int, dict[str, Any]] = {}
        self._lock = asyncio.Lock()

    async def conectar(self, websocket: WebSocket, rol: str, token: str = "") -> ClienteWS:
        await websocket.accept()
        cliente = ClienteWS(websocket=websocket, rol=rol, token=token)
        async with self._lock:
            self._clientes.append(cliente)
        await self.broadcast_estado()
        return cliente

    async def desconectar(self, cliente: ClienteWS) -> None:
        async with self._lock:
            if cliente in self._clientes:
                self._clientes.remove(cliente)
        await self.broadcast_estado()

    def obtener_estado(self) -> dict[str, Any]:
        items_list = []
        total = 0.0
        cantidad_total = 0.0
        for item in self._items.values():
            sub = round(item["precio_unitario"] * item["cantidad"], 2)
            total += sub
            cantidad_total += item["cantidad"]
            items_list.append(
                {
                    "producto_id": item["producto_id"],
                    "codigo_barras": item["codigo_barras"],
                    "nombre": item["nombre"],
                    "precio_unitario": item["precio_unitario"],
                    "cantidad": item["cantidad"],
                    "unidad": item["unidad"],
                    "subtotal": sub,
                }
            )
        moviles = sum(1 for c in self._clientes if c.rol == "movil")
        return {
            "items": items_list,
            "total": round(total, 2),
            "cantidad_total": round(cantidad_total, 3),
            "clientes_moviles": moviles,
        }

    async def agregar_producto(self, producto: dict[str, Any], cantidad: float = 1.0) -> dict[str, Any]:
        async with self._lock:
            pid = int(producto["id"])
            if pid in self._items:
                self._items[pid]["cantidad"] = round(self._items[pid]["cantidad"] + cantidad, 3)
            else:
                self._items[pid] = {
                    "producto_id": pid,
                    "codigo_barras": producto["codigo_barras"],
                    "nombre": producto["nombre"],
                    "precio_unitario": float(producto["precio"]),
                    "cantidad": round(cantidad, 3),
                    "unidad": producto.get("unidad", "un"),
                }
        await self.broadcast_estado(evento="item_agregado", detalle=producto["nombre"])
        return self.obtener_estado()

    async def actualizar_cantidad(self, producto_id: int, cantidad: float) -> dict[str, Any]:
        async with self._lock:
            if cantidad <= 0:
                self._items.pop(producto_id, None)
            elif producto_id in self._items:
                self._items[producto_id]["cantidad"] = round(cantidad, 3)
        await self.broadcast_estado(evento="cantidad_actualizada")
        return self.obtener_estado()

    async def quitar_producto(self, producto_id: int) -> dict[str, Any]:
        async with self._lock:
            self._items.pop(producto_id, None)
        await self.broadcast_estado(evento="item_eliminado")
        return self.obtener_estado()

    async def vaciar_carrito(self, evento: str = "carrito_vaciado", venta: dict[str, Any] | None = None) -> None:
        async with self._lock:
            self._items.clear()
        await self.broadcast_estado(evento=evento, venta=venta)

    async def broadcast_estado(
        self,
        evento: str = "sync",
        detalle: str | None = None,
        venta: dict[str, Any] | None = None,
    ) -> None:
        payload: dict[str, Any] = {
            "type": evento,
            "carrito": self.obtener_estado(),
        }
        if detalle:
            payload["detalle"] = detalle
        if venta:
            payload["venta"] = venta

        desconectados: list[ClienteWS] = []
        for cliente in list(self._clientes):
            try:
                await cliente.websocket.send_json(payload)
            except Exception:
                desconectados.append(cliente)

        if desconectados:
            async with self._lock:
                for c in desconectados:
                    if c in self._clientes:
                        self._clientes.remove(c)


ws_manager = CarritoWSManager()
