import { useCallback, useEffect, useRef, useState } from 'react';
import type { CarritoEstado, VentaOut } from '../types/pos';

const EMPTY_CART: CarritoEstado = {
  items: [],
  total: 0,
  cantidad_total: 0,
  clientes_moviles: 0,
};

interface UseCarritoWSOptions {
  rol: 'desktop' | 'movil';
  token?: string;
  onVentaCompletada?: (venta: VentaOut) => void;
  onErrorMensaje?: (mensaje: string) => void;
}

export function useCarritoWS({
  rol,
  token = '',
  onVentaCompletada,
  onErrorMensaje,
}: UseCarritoWSOptions) {
  const [carrito, setCarrito] = useState<CarritoEstado>(EMPTY_CART);
  const [conectado, setConectado] = useState(false);
  const [rechazado, setRechazado] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const onVentaRef = useRef(onVentaCompletada);
  const onErrorRef = useRef(onErrorMensaje);

  onVentaRef.current = onVentaCompletada;
  onErrorRef.current = onErrorMensaje;

  useEffect(() => {
    let activo = true;

    const conectar = () => {
      if (!activo) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({ rol });
      if (token) params.set('token', token);
      const wsUrl = `${protocol}//${window.location.host}/ws/carrito?${params.toString()}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!activo) return;
        setConectado(true);
        setRechazado(false);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.carrito) {
            setCarrito(data.carrito);
          }
          if (data.type === 'venta_completada' && data.venta) {
            onVentaRef.current?.(data.venta);
          } else if (data.type === 'error' && data.mensaje) {
            onErrorRef.current?.(data.mensaje);
          }
        } catch {
          // Ignorar tramas no JSON
        }
      };

      ws.onclose = (ev) => {
        if (!activo) return;
        setConectado(false);
        if (ev.code === 4001) {
          setRechazado(true);
          return;
        }
        reconnectTimer.current = window.setTimeout(conectar, 1500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    conectar();

    return () => {
      activo = false;
      if (reconnectTimer.current) {
        window.clearTimeout(reconnectTimer.current);
      }
      wsRef.current?.close();
    };
  }, [rol, token]);

  const send = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const agregarProducto = useCallback(
    (productoId: number, cantidad = 1) => {
      send({ action: 'add_item', producto_id: productoId, cantidad });
    },
    [send]
  );

  const agregarPorCodigo = useCallback(
    (codigoBarras: string, cantidad = 1) => {
      send({ action: 'add_by_barcode', codigo_barras: codigoBarras, cantidad });
    },
    [send]
  );

  const actualizarCantidad = useCallback(
    (productoId: number, cantidad: number) => {
      send({ action: 'update_qty', producto_id: productoId, cantidad });
    },
    [send]
  );

  const quitarProducto = useCallback(
    (productoId: number) => {
      send({ action: 'remove_item', producto_id: productoId });
    },
    [send]
  );

  const vaciarCarrito = useCallback(() => {
    send({ action: 'clear_cart' });
  }, [send]);

  return {
    carrito,
    conectado,
    rechazado,
    agregarProducto,
    agregarPorCodigo,
    actualizarCantidad,
    quitarProducto,
    vaciarCarrito,
  };
}
