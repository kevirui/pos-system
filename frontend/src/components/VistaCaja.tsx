import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  FileCheck2,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useCarritoWS } from '../hooks/useCarritoWS';
import type { MetodoPago, Producto, TipoComprobante, VentaOut } from '../types/pos';
import { HeaderCaja } from './HeaderCaja';
import { ModalQR } from './ModalQR';

const METODOS_PAGO: { id: MetodoPago; label: string }[] = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'debito', label: 'Débito' },
  { id: 'transferencia', label: 'Transf.' },
  { id: 'qr', label: 'QR' },
];

export function VistaCaja() {
  const [busqueda, setBusqueda] = useState('');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('efectivo');
  const [qrAbierto, setQrAbierto] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [ultimaVenta, setUltimaVenta] = useState<VentaOut | null>(null);
  const [alerta, setAlerta] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const mostrarAlerta = useCallback((msg: string) => {
    setAlerta(msg);
    window.setTimeout(() => setAlerta(null), 3500);
  }, []);

  const {
    carrito,
    conectado,
    agregarProducto,
    agregarPorCodigo,
    actualizarCantidad,
    quitarProducto,
    vaciarCarrito,
  } = useCarritoWS({
    rol: 'desktop',
    onVentaCompletada: (venta) => {
      setUltimaVenta(venta);
      window.setTimeout(() => setUltimaVenta(null), 7000);
    },
    onErrorMensaje: mostrarAlerta,
  });

  // Cargar catálogo inicial / filtrar en vivo
  useEffect(() => {
    let cancelado = false;
    const cargar = async () => {
      const qs = busqueda.trim() ? `?q=${encodeURIComponent(busqueda.trim())}` : '';
      try {
        const res = await fetch(`/api/productos${qs}`);
        if (res.ok && !cancelado) {
          setProductos(await res.json());
        }
      } catch {
        // Reintento silencioso
      }
    };
    const t = window.setTimeout(cargar, 80);
    return () => {
      cancelado = true;
      window.clearTimeout(t);
    };
  }, [busqueda]);

  const emitirVenta = useCallback(
    async (tipo: TipoComprobante) => {
      if (cobrando || carrito.items.length === 0) return;
      setCobrando(true);
      try {
        const res = await fetch('/api/ventas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tipo,
            metodo_pago: metodoPago,
            imprimir: true,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || 'Error registrando venta');
        }
        const venta: VentaOut = await res.json();
        setUltimaVenta(venta);
        searchInputRef.current?.focus();
      } catch (err) {
        mostrarAlerta(err instanceof Error ? err.message : 'Error al cobrar');
      } finally {
        setCobrando(false);
      }
    },
    [cobrando, carrito.items.length, metodoPago, mostrarAlerta]
  );

  // Atajos de teclado de caja (F2, F4, F8, F9, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F4') {
        e.preventDefault();
        setQrAbierto((v) => !v);
      } else if (e.key === 'F8') {
        e.preventDefault();
        emitirVenta('X');
      } else if (e.key === 'F9') {
        e.preventDefault();
        emitirVenta('C');
      } else if (e.key === 'Escape') {
        if (qrAbierto) {
          setQrAbierto(false);
        } else if (busqueda) {
          setBusqueda('');
        }
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [emitirVenta, qrAbierto, busqueda]);

  // Enter en buscador: soporta lector de códigos de barras HID o selección rápida
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const valor = busqueda.trim();
    if (!valor) return;

    const exacto = productos.find((p) => p.codigo_barras === valor);
    if (exacto) {
      agregarProducto(exacto.id, 1);
      setBusqueda('');
      return;
    }

    if (/^\d{6,}$/.test(valor)) {
      agregarPorCodigo(valor, 1);
      setBusqueda('');
      return;
    }

    if (productos.length === 1) {
      agregarProducto(productos[0].id, 1);
      setBusqueda('');
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      <HeaderCaja
        conectado={conectado}
        clientesMoviles={carrito.clientes_moviles}
        onAbrirQR={() => setQrAbierto(true)}
      />

      {/* Alertas / Confirmación de venta */}
      {alerta && (
        <div className="bg-red-600 px-4 py-2 text-center text-sm font-semibold text-white">
          {alerta}
        </div>
      )}
      {ultimaVenta && (
        <div className="flex items-center justify-between border-b border-emerald-500/30 bg-emerald-950/80 px-4 py-2 text-sm text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>
              <strong>
                {ultimaVenta.tipo === 'C' ? 'Factura C (ARCA)' : 'Comprobante X'}
              </strong>{' '}
              #{String(ultimaVenta.punto_venta).padStart(4, '0')}-
              {String(ultimaVenta.nro_comprobante).padStart(8, '0')} · Total:{' '}
              <strong>${ultimaVenta.total.toLocaleString('es-AR')}</strong>
              {ultimaVenta.cae && (
                <span className="ml-2 font-mono text-xs text-emerald-300">
                  CAE: {ultimaVenta.cae} (Vto: {ultimaVenta.cae_vencimiento})
                </span>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setUltimaVenta(null)}
            className="text-xs underline hover:text-white"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Cuerpo principal en 2 columnas */}
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Columna izquierda: Buscador HID + Catálogo */}
        <section className="flex min-h-0 flex-col border-r border-slate-800 p-4 lg:col-span-7">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              autoFocus
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Escanear código de barras o buscar producto... (F2)"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 py-3 pl-11 pr-24 text-base text-white placeholder-slate-400 focus:border-amber-500 focus:outline-none"
            />
            <div className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1 text-xs text-slate-400">
              <Barcode className="h-4 w-4" />
              <span>HID</span>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
            {productos.map((prod) => (
              <button
                key={prod.id}
                type="button"
                onClick={() => agregarProducto(prod.id, 1)}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-3 text-left transition-colors hover:border-amber-500/60 hover:bg-slate-800 active:scale-[0.99]"
              >
                <div>
                  <span className="inline-block rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                    {prod.categoria}
                  </span>
                  <h3 className="mt-1.5 line-clamp-2 text-sm font-semibold text-white">
                    {prod.nombre}
                  </h3>
                </div>
                <div className="mt-3 flex items-end justify-between">
                  <span className="font-mono text-base font-bold text-amber-400">
                    ${prod.precio.toLocaleString('es-AR')}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Stock: {prod.stock} {prod.unidad}
                  </span>
                </div>
              </button>
            ))}
            {productos.length === 0 && (
              <div className="col-span-full py-12 text-center text-sm text-slate-500">
                No se encontraron productos para &quot;{busqueda}&quot;.
              </div>
            )}
          </div>
        </section>

        {/* Columna derecha: Carrito sincronizado + Cobro */}
        <section className="flex min-h-0 flex-col bg-slate-900/60 p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-amber-400" />
              <h2 className="text-base font-bold text-white">
                Carrito Activo ({carrito.items.length})
              </h2>
            </div>
            {carrito.items.length > 0 && (
              <button
                type="button"
                onClick={vaciarCarrito}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-red-950/60 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Vaciar
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
            {carrito.items.map((item) => (
              <div
                key={item.producto_id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{item.nombre}</p>
                  <p className="text-xs text-slate-400">
                    ${item.precio_unitario.toLocaleString('es-AR')} x {item.cantidad} {item.unidad}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => actualizarCantidad(item.producto_id, item.cantidad - 1)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-8 text-center font-mono text-sm font-bold">
                    {item.cantidad}
                  </span>
                  <button
                    type="button"
                    onClick={() => actualizarCantidad(item.producto_id, item.cantidad + 1)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-20 text-right font-mono text-sm font-bold text-amber-400">
                    ${item.subtotal.toLocaleString('es-AR')}
                  </span>
                  <button
                    type="button"
                    onClick={() => quitarProducto(item.producto_id)}
                    className="ml-1 rounded p-1 text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}

            {carrito.items.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
                <ShoppingCart className="mb-2 h-10 w-10 opacity-30" />
                <p className="text-sm">Escaneá un producto o sumalo desde el celular.</p>
              </div>
            )}
          </div>

          {/* Panel inferior de cobro */}
          <div className="mt-4 border-t border-slate-800 pt-3">
            <div className="mb-3 grid grid-cols-4 gap-1.5">
              {METODOS_PAGO.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetodoPago(m.id)}
                  className={`rounded-lg border py-1.5 text-xs font-semibold ${
                    metodoPago === m.id
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="mb-3 flex items-baseline justify-between rounded-xl bg-slate-950 px-4 py-3">
              <span className="text-sm font-medium text-slate-400">TOTAL A COBRAR</span>
              <span className="font-mono text-3xl font-extrabold text-white">
                ${carrito.total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={cobrando || carrito.items.length === 0}
                onClick={() => emitirVenta('X')}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Receipt className="h-5 w-5" />
                <div className="text-left">
                  <div>Comprobante X</div>
                  <div className="text-[10px] font-normal text-emerald-100">Offline · F8</div>
                </div>
              </button>

              <button
                type="button"
                disabled={cobrando || carrito.items.length === 0}
                onClick={() => emitirVenta('C')}
                className="flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <FileCheck2 className="h-5 w-5" />
                <div className="text-left">
                  <div>Factura C</div>
                  <div className="text-[10px] font-normal text-sky-100">ARCA / AFIP · F9</div>
                </div>
              </button>
            </div>
          </div>
        </section>
      </main>

      <ModalQR
        abierto={qrAbierto}
        clientesMoviles={carrito.clientes_moviles}
        onCerrar={() => setQrAbierto(false)}
      />
    </div>
  );
}
