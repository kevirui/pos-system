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
    <div className="flex h-screen flex-col overflow-hidden bg-brand-canvas text-brand-espresso">
      <HeaderCaja
        conectado={conectado}
        clientesMoviles={carrito.clientes_moviles}
        onAbrirQR={() => setQrAbierto(true)}
      />

      {/* Alertas / Confirmación de venta */}
      {alerta && (
        <div className="border-b border-brand-terracotta/30 bg-brand-terracotta/10 px-5 py-2 text-center text-xs font-semibold text-brand-terracotta">
          {alerta}
        </div>
      )}
      {ultimaVenta && (
        <div className="flex items-center justify-between border-b border-brand-border bg-brand-subtle px-5 py-2 text-xs text-brand-espresso">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-brand-olive" />
            <span>
              <strong>
                {ultimaVenta.tipo === 'C' ? 'Factura C (ARCA)' : 'Comprobante X'}
              </strong>{' '}
              #{String(ultimaVenta.punto_venta).padStart(4, '0')}-
              {String(ultimaVenta.nro_comprobante).padStart(8, '0')} · Total:{' '}
              <strong className="tabular-nums">
                ${ultimaVenta.total.toLocaleString('es-AR')}
              </strong>
              {ultimaVenta.cae && (
                <span className="ml-2 font-mono text-[11px] text-brand-ink">
                  CAE: {ultimaVenta.cae} (Vto: {ultimaVenta.cae_vencimiento})
                </span>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setUltimaVenta(null)}
            className="text-[11px] font-medium text-brand-ink underline hover:text-brand-espresso"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Cuerpo principal en 2 columnas */}
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Columna izquierda: Buscador HID + Catálogo */}
        <section className="flex min-h-0 flex-col p-5 lg:col-span-7">
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
            <input
              ref={searchInputRef}
              type="text"
              autoFocus
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Escanear código de barras o buscar producto..."
              className="w-full rounded-md border border-brand-border bg-brand-surface py-2.5 pl-10 pr-24 text-sm text-brand-espresso placeholder-brand-muted focus:border-brand-copper focus:outline-none"
            />
            <div className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-[11px] text-brand-muted">
              <Barcode className="h-3.5 w-3.5" />
              <kbd className="rounded border border-brand-border bg-brand-canvas px-1.5 py-0.5 font-mono text-[10px]">
                F2
              </kbd>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
            {productos.map((prod) => (
              <button
                key={prod.id}
                type="button"
                onClick={() => agregarProducto(prod.id, 1)}
                className="flex flex-col justify-between rounded-md border border-brand-border bg-brand-surface p-3.5 text-left transition-colors hover:border-brand-copper/70 hover:bg-brand-cream/40 active:bg-brand-subtle"
              >
                <div>
                  <span className="text-[10px] font-medium uppercase tracking-wider text-brand-muted">
                    {prod.categoria}
                  </span>
                  <h3 className="mt-1 line-clamp-2 text-sm font-medium leading-snug text-brand-espresso">
                    {prod.nombre}
                  </h3>
                </div>
                <div className="mt-3 flex items-baseline justify-between border-t border-brand-border/60 pt-2">
                  <span className="font-mono text-sm font-semibold tabular-nums text-brand-copper">
                    ${prod.precio.toLocaleString('es-AR')}
                  </span>
                  <span className="text-[11px] tabular-nums text-brand-muted">
                    {prod.stock} {prod.unidad}
                  </span>
                </div>
              </button>
            ))}
            {productos.length === 0 && (
              <div className="col-span-full py-12 text-center text-sm text-brand-muted">
                Sin resultados para &quot;{busqueda}&quot;.
              </div>
            )}
          </div>
        </section>

        {/* Columna derecha: Ticket / Carrito sincronizado + Cobro */}
        <section className="flex min-h-0 flex-col border-l border-brand-border bg-brand-surface p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between border-b border-brand-border pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-brand-copper" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-espresso">
                Detalle de venta ({carrito.items.length})
              </h2>
            </div>
            {carrito.items.length > 0 && (
              <button
                type="button"
                onClick={vaciarCarrito}
                className="flex items-center gap-1 rounded px-2 py-1 text-xs text-brand-muted hover:bg-brand-subtle hover:text-brand-terracotta"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Vaciar
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 divide-y divide-brand-border/70 overflow-y-auto pr-1">
            {carrito.items.map((item) => (
              <div
                key={item.producto_id}
                className="flex items-center justify-between gap-2 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-brand-espresso">{item.nombre}</p>
                  <p className="text-xs tabular-nums text-brand-muted">
                    ${item.precio_unitario.toLocaleString('es-AR')} × {item.cantidad} {item.unidad}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => actualizarCantidad(item.producto_id, item.cantidad - 1)}
                    className="flex h-7 w-7 items-center justify-center rounded border border-brand-border bg-brand-canvas text-brand-espresso hover:bg-brand-subtle"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-7 text-center font-mono text-xs font-semibold tabular-nums">
                    {item.cantidad}
                  </span>
                  <button
                    type="button"
                    onClick={() => actualizarCantidad(item.producto_id, item.cantidad + 1)}
                    className="flex h-7 w-7 items-center justify-center rounded border border-brand-border bg-brand-canvas text-brand-espresso hover:bg-brand-subtle"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  <span className="w-20 text-right font-mono text-sm font-semibold tabular-nums text-brand-espresso">
                    ${item.subtotal.toLocaleString('es-AR')}
                  </span>
                  <button
                    type="button"
                    onClick={() => quitarProducto(item.producto_id)}
                    className="ml-0.5 rounded p-1 text-brand-muted hover:text-brand-terracotta"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {carrito.items.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center text-center text-brand-muted">
                <ShoppingCart className="mb-2 h-8 w-8 opacity-35" />
                <p className="text-xs">Escaneá un producto o sumalo desde el móvil vinculado.</p>
              </div>
            )}
          </div>

          {/* Panel inferior de cobro */}
          <div className="mt-4 border-t border-brand-border pt-4">
            <div className="mb-3 grid grid-cols-4 gap-1.5">
              {METODOS_PAGO.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetodoPago(m.id)}
                  className={`rounded-md border py-1.5 text-xs font-medium transition-colors ${
                    metodoPago === m.id
                      ? 'border-brand-espresso bg-brand-espresso text-brand-cream'
                      : 'border-brand-border bg-brand-canvas text-brand-ink hover:bg-brand-subtle'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="mb-3 flex items-baseline justify-between rounded-md border border-brand-border bg-brand-canvas px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-brand-ink">
                Total a cobrar
              </span>
              <span className="font-mono text-2xl font-bold tabular-nums text-brand-espresso">
                ${carrito.total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={cobrando || carrito.items.length === 0}
                onClick={() => emitirVenta('X')}
                className="flex items-center justify-center gap-2 rounded-md bg-brand-copper px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-copper-hover disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Receipt className="h-4 w-4" />
                <div className="text-left leading-tight">
                  <div>Comprobante X</div>
                  <div className="text-[10px] font-normal opacity-80">Interno · F8</div>
                </div>
              </button>

              <button
                type="button"
                disabled={cobrando || carrito.items.length === 0}
                onClick={() => emitirVenta('C')}
                className="flex items-center justify-center gap-2 rounded-md bg-brand-espresso px-4 py-3 text-sm font-semibold text-brand-cream transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <FileCheck2 className="h-4 w-4" />
                <div className="text-left leading-tight">
                  <div>Factura C</div>
                  <div className="text-[10px] font-normal opacity-75">ARCA / AFIP · F9</div>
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
