import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  Plus,
  Receipt,
  Trash2,
  User,
} from 'lucide-react';
import type {
  ComprobanteDirectoOut,
  ItemImporte,
  MetodoPago,
  TipoComprobante,
} from '../types/pos';
import { HeaderCaja } from './HeaderCaja';

const METODOS_PAGO: { id: MetodoPago; label: string }[] = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'debito', label: 'Débito' },
  { id: 'transferencia', label: 'Transf.' },
  { id: 'qr', label: 'QR' },
];

function parsearMonto(raw: string): number {
  const normalizado = raw.replace(/\./g, '').replace(',', '.').trim();
  const n = Number(normalizado);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export function VistaCobroRapido() {
  const [montoTexto, setMontoTexto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [items, setItems] = useState<ItemImporte[]>([]);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('efectivo');

  // Datos opcionales del cliente (solo si pide Factura C con DNI o CUIT)
  const [mostrarCliente, setMostrarCliente] = useState(false);
  const [docTipo, setDocTipo] = useState<number>(99); // 99 = Consumidor Final, 96 = DNI, 80 = CUIT
  const [docNro, setDocNro] = useState('');

  const [emitiendo, setEmitiendo] = useState(false);
  const [ultimoComprobante, setUltimoComprobante] = useState<ComprobanteDirectoOut | null>(null);
  const [alerta, setAlerta] = useState<string | null>(null);

  const montoInputRef = useRef<HTMLInputElement>(null);
  const nextIdRef = useRef(1);

  const montoActual = parsearMonto(montoTexto);
  const totalAcumulado = items.reduce((acc, it) => acc + it.monto, 0);
  const totalFinal = Math.round((totalAcumulado + montoActual) * 100) / 100;

  const mostrarAlerta = useCallback((msg: string) => {
    setAlerta(msg);
    window.setTimeout(() => setAlerta(null), 3500);
  }, []);

  const sumarImporte = useCallback(() => {
    if (montoActual <= 0) return;
    setItems((prev) => [
      ...prev,
      {
        id: nextIdRef.current++,
        descripcion: descripcion.trim() || 'Varios',
        monto: montoActual,
      },
    ]);
    setMontoTexto('');
    setDescripcion('');
    montoInputRef.current?.focus();
  }, [montoActual, descripcion]);

  const limpiarTodo = useCallback(() => {
    setMontoTexto('');
    setDescripcion('');
    setItems([]);
    setDocTipo(99);
    setDocNro('');
    setMostrarCliente(false);
    montoInputRef.current?.focus();
  }, []);

  const emitir = useCallback(
    async (tipo: TipoComprobante) => {
      if (emitiendo) return;
      if (totalFinal <= 0) {
        mostrarAlerta('Ingresá un monto mayor a cero.');
        montoInputRef.current?.focus();
        return;
      }

      const itemsPayload =
        items.length > 0
          ? [
              ...items.map((it) => ({ descripcion: it.descripcion, monto: it.monto })),
              ...(montoActual > 0
                ? [{ descripcion: descripcion.trim() || 'Varios', monto: montoActual }]
                : []),
            ]
          : [];

      const docTipoFinal = mostrarCliente && docTipo !== 99 && docNro.trim() ? docTipo : 99;
      const docNroFinal = docTipoFinal === 99 ? '0' : docNro.replace(/\D/g, '') || '0';

      setEmitiendo(true);
      try {
        const res = await fetch('/api/cobro-directo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tipo,
            monto: totalFinal,
            descripcion: descripcion.trim() || 'Varios',
            items: itemsPayload,
            metodo_pago: metodoPago,
            cliente_doc_tipo: docTipoFinal,
            cliente_doc_nro: docNroFinal,
            imprimir: true,
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || 'No se pudo emitir el comprobante.');
        }

        const comprobante: ComprobanteDirectoOut = await res.json();
        setUltimoComprobante(comprobante);
        limpiarTodo();
      } catch (err) {
        mostrarAlerta(err instanceof Error ? err.message : 'Error al emitir.');
      } finally {
        setEmitiendo(false);
      }
    },
    [
      emitiendo,
      totalFinal,
      items,
      montoActual,
      descripcion,
      metodoPago,
      mostrarCliente,
      docTipo,
      docNro,
      mostrarAlerta,
      limpiarTodo,
    ]
  );

  // Atajos de teclado: F8 Comprobante X, F9 Factura C, Esc limpiar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F8') {
        e.preventDefault();
        emitir('X');
      } else if (e.key === 'F9') {
        e.preventDefault();
        emitir('C');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        limpiarTodo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [emitir, limpiarTodo]);

  const handleMontoKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === '+') {
      e.preventDefault();
      sumarImporte();
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-brand-canvas text-brand-espresso">
      <HeaderCaja />

      {alerta && (
        <div className="border-b border-brand-terracotta/30 bg-brand-terracotta/10 px-5 py-2 text-center text-xs font-semibold text-brand-terracotta">
          {alerta}
        </div>
      )}

      {ultimoComprobante && (
        <div className="flex items-center justify-between border-b border-brand-border bg-brand-subtle px-5 py-2 text-xs text-brand-espresso">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-brand-olive" />
            <span>
              <strong>
                {ultimoComprobante.tipo === 'C' ? 'Factura C' : 'Comprobante X'}
              </strong>{' '}
              #{String(ultimoComprobante.punto_venta).padStart(4, '0')}-
              {String(ultimoComprobante.nro_comprobante).padStart(8, '0')} · Total:{' '}
              <strong className="tabular-nums">
                ${ultimoComprobante.total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
              </strong>
              {ultimoComprobante.cae && (
                <span className="ml-2 font-mono text-[11px] text-brand-ink">
                  CAE: {ultimoComprobante.cae}
                </span>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setUltimoComprobante(null)}
            className="text-[11px] font-medium text-brand-ink underline hover:text-brand-espresso"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Área principal centrada y minimalista */}
      <main className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-5">
        <div className="w-full max-w-xl rounded-lg border border-brand-border bg-brand-surface p-6">
          {/* Ingreso rápido de monto */}
          <div className="mb-4">
            <label
              htmlFor="monto-input"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-brand-muted"
            >
              Monto
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-2xl font-semibold text-brand-muted">
                  $
                </span>
                <input
                  id="monto-input"
                  ref={montoInputRef}
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  value={montoTexto}
                  onChange={(e) => {
                    const limpio = e.target.value.replace(/[^0-9.,]/g, '');
                    setMontoTexto(limpio);
                  }}
                  onKeyDown={handleMontoKeyDown}
                  placeholder="0,00"
                  className="w-full rounded-md border border-brand-border bg-brand-canvas py-3.5 pl-10 pr-4 font-mono text-3xl font-bold tabular-nums text-brand-espresso placeholder-brand-muted/60 focus:border-brand-copper focus:bg-brand-surface focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={sumarImporte}
                disabled={montoActual <= 0}
                title="Sumar otro importe (Enter)"
                className="flex items-center justify-center gap-1 rounded-md border border-brand-border bg-brand-canvas px-4 text-xs font-medium text-brand-espresso hover:bg-brand-subtle disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Sumar</span>
              </button>
            </div>

            <input
              type="text"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              onKeyDown={handleMontoKeyDown}
              placeholder="Concepto opcional (por defecto: Varios)"
              className="mt-2 w-full rounded-md border border-brand-border bg-brand-surface px-3 py-2 text-xs text-brand-espresso placeholder-brand-muted focus:border-brand-copper focus:outline-none"
            />
          </div>

          {/* Lista temporal de importes sumados (solo si se agregaron varios) */}
          {items.length > 0 && (
            <div className="mb-4 rounded-md border border-brand-border bg-brand-canvas p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-muted">
                  Importes ({items.length})
                </span>
                <button
                  type="button"
                  onClick={() => setItems([])}
                  className="text-[11px] text-brand-muted hover:text-brand-terracotta"
                >
                  Limpiar
                </button>
              </div>
              <div className="max-h-32 divide-y divide-brand-border/70 overflow-y-auto">
                {items.map((it) => (
                  <div key={it.id} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="truncate pr-2 text-brand-espresso">{it.descripcion}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold tabular-nums text-brand-espresso">
                        ${it.monto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                      </span>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                        className="text-brand-muted hover:text-brand-terracotta"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Medio de pago */}
          <div className="mb-4">
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-brand-muted">
              Medio de pago
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {METODOS_PAGO.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetodoPago(m.id)}
                  className={`rounded-md border py-2 text-xs font-medium transition-colors ${
                    metodoPago === m.id
                      ? 'border-brand-espresso bg-brand-espresso text-brand-cream'
                      : 'border-brand-border bg-brand-canvas text-brand-ink hover:bg-brand-subtle'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Datos opcionales del cliente para Factura C */}
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setMostrarCliente((v) => !v)}
              className="flex w-full items-center justify-between rounded-md border border-brand-border bg-brand-canvas px-3 py-2 text-xs font-medium text-brand-ink hover:bg-brand-subtle"
            >
              <span className="flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-brand-muted" />
                {docTipo === 99 || !docNro.trim()
                  ? 'Cliente: Consumidor Final'
                  : `Cliente: ${docTipo === 80 ? 'CUIT' : 'DNI'} ${docNro}`}
              </span>
              {mostrarCliente ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {mostrarCliente && (
              <div className="mt-2 grid grid-cols-3 gap-2">
                <select
                  value={docTipo}
                  onChange={(e) => setDocTipo(Number(e.target.value))}
                  className="rounded-md border border-brand-border bg-brand-surface px-2.5 py-2 text-xs text-brand-espresso focus:border-brand-copper focus:outline-none"
                >
                  <option value={99}>Cons. Final</option>
                  <option value={96}>DNI</option>
                  <option value={80}>CUIT</option>
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  disabled={docTipo === 99}
                  value={docNro}
                  onChange={(e) => setDocNro(e.target.value.replace(/\D/g, ''))}
                  placeholder="Número sin guiones"
                  className="col-span-2 rounded-md border border-brand-border bg-brand-surface px-3 py-2 font-mono text-xs text-brand-espresso placeholder-brand-muted focus:border-brand-copper focus:outline-none disabled:bg-brand-canvas disabled:opacity-50"
                />
              </div>
            )}
          </div>

          {/* Total final */}
          <div className="mb-4 flex items-baseline justify-between rounded-md border border-brand-border bg-brand-canvas px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-ink">
              Total
            </span>
            <span className="font-mono text-3xl font-bold tabular-nums text-brand-espresso">
              ${totalFinal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
            </span>
          </div>

          {/* Botones de emisión directa */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={emitiendo || totalFinal <= 0}
              onClick={() => emitir('X')}
              className="flex items-center justify-center gap-2 rounded-md bg-brand-copper px-4 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-copper-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Receipt className="h-4 w-4" />
              <div className="text-left leading-tight">
                <div>Comprobante X</div>
                <div className="text-[10px] font-normal opacity-80">F8</div>
              </div>
            </button>

            <button
              type="button"
              disabled={emitiendo || totalFinal <= 0}
              onClick={() => emitir('C')}
              className="flex items-center justify-center gap-2 rounded-md bg-brand-espresso px-4 py-3.5 text-sm font-semibold text-brand-cream transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileCheck2 className="h-4 w-4" />
              <div className="text-left leading-tight">
                <div>Factura C</div>
                <div className="text-[10px] font-normal opacity-75">F9</div>
              </div>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
