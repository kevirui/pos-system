import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCarritoWS } from '../hooks/useCarritoWS';
import type { Producto } from '../types/pos';
import { BrandLogo } from './BrandLogo';

interface VistaMovilProps {
  token: string;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export function VistaMovil({ token }: VistaMovilProps) {
  const [busqueda, setBusqueda] = useState('');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [camaraActiva, setCamaraActiva] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const ultimoCodigoRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  const notificar = useCallback((msg: string) => {
    setAviso(msg);
    window.setTimeout(() => setAviso(null), 3000);
  }, []);

  const {
    carrito,
    conectado,
    rechazado,
    agregarProducto,
    agregarPorCodigo,
    actualizarCantidad,
    quitarProducto,
  } = useCarritoWS({
    rol: 'movil',
    token,
    onVentaCompletada: (v) =>
      notificar(`Venta cobrada en caja ($${v.total.toLocaleString('es-AR')})`),
    onErrorMensaje: notificar,
  });

  useEffect(() => {
    let cancelado = false;
    const buscar = async () => {
      const qs = busqueda.trim() ? `?q=${encodeURIComponent(busqueda.trim())}&limit=25` : '?limit=25';
      try {
        const res = await fetch(`/api/productos${qs}`);
        if (res.ok && !cancelado) setProductos(await res.json());
      } catch {
        // Silencioso
      }
    };
    const t = window.setTimeout(buscar, 120);
    return () => {
      cancelado = true;
      window.clearTimeout(t);
    };
  }, [busqueda]);

  const detenerCamara = useCallback(() => {
    if (scanIntervalRef.current) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCamaraActiva(false);
  }, []);

  useEffect(() => detenerCamara, [detenerCamara]);

  const iniciarCamara = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      notificar('La cámara requiere HTTPS o Chrome Android. Usá el buscador rápido abajo.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCamaraActiva(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 80);

      if (window.BarcodeDetector) {
        const detector = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'code_128', 'upc_a', 'upc_e', 'qr_code'],
        });
        scanIntervalRef.current = window.setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            const raw = barcodes[0]?.rawValue;
            if (raw) {
              const now = Date.now();
              if (
                ultimoCodigoRef.current.code !== raw ||
                now - ultimoCodigoRef.current.ts > 2000
              ) {
                ultimoCodigoRef.current = { code: raw, ts: now };
                agregarPorCodigo(raw, 1);
                notificar(`Escaneado: ${raw}`);
                navigator.vibrate?.(60);
              }
            }
          } catch {
            // Frame inválido
          }
        }, 350);
      } else {
        notificar('Cámara activa (tu navegador no soporta BarcodeDetector nativo).');
      }
    } catch {
      notificar('No se pudo abrir la cámara. Revisá los permisos o buscá por nombre/código.');
    }
  };

  if (rechazado || !token) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-brand-canvas p-6 text-center text-brand-espresso">
        <BrandLogo className="mb-4 h-24 w-24 border border-brand-border" />
        <WifiOff className="mb-2 h-6 w-6 text-brand-terracotta" />
        <h1 className="text-lg font-semibold">Sesión QR inválida o expirada</h1>
        <p className="mt-2 max-w-xs text-xs leading-relaxed text-brand-ink">
          Volvé a escanear el código QR desde la pantalla de la caja principal (tecla F4).
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-brand-canvas pb-20 text-brand-espresso">
      {/* Cabecera móvil */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-brand-border bg-brand-surface px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <BrandLogo className="h-9 w-9 border border-brand-border" />
          <div>
            <h1 className="text-sm font-semibold leading-tight text-brand-espresso">
              Buen Día Capilla
            </h1>
            <p className="text-[11px] text-brand-muted">Escáner móvil · Carrito en vivo</p>
          </div>
        </div>
        <div
          className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
            conectado
              ? 'border-brand-border bg-brand-canvas text-brand-olive'
              : 'border-brand-terracotta/40 bg-brand-terracotta/10 text-brand-terracotta'
          }`}
        >
          {conectado ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          <span>{conectado ? 'Vinculado' : 'Sin conexión'}</span>
        </div>
      </header>

      {aviso && (
        <div className="border-b border-brand-border bg-brand-espresso px-4 py-2 text-center text-xs font-medium text-brand-cream">
          {aviso}
        </div>
      )}

      <div className="space-y-4 p-4">
        {/* Botón escáner cámara */}
        <div>
          <button
            type="button"
            onClick={camaraActiva ? detenerCamara : iniciarCamara}
            className={`flex w-full items-center justify-center gap-2 rounded-md py-3 text-xs font-semibold ${
              camaraActiva
                ? 'bg-brand-terracotta text-white'
                : 'bg-brand-espresso text-brand-cream active:opacity-90'
            }`}
          >
            {camaraActiva ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
            {camaraActiva ? 'Detener cámara' : 'Escanear código de barras'}
          </button>

          {camaraActiva && (
            <div className="mt-2 overflow-hidden rounded-md border border-brand-border bg-black">
              <video ref={videoRef} playsInline muted className="h-48 w-full object-cover" />
            </div>
          )}
        </div>

        {/* Buscador rápido */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && /^\d{6,}$/.test(busqueda.trim())) {
                agregarPorCodigo(busqueda.trim(), 1);
                setBusqueda('');
              }
            }}
            placeholder="Buscar producto o escribir código..."
            className="w-full rounded-md border border-brand-border bg-brand-surface py-2.5 pl-9 pr-4 text-sm text-brand-espresso placeholder-brand-muted focus:border-brand-copper focus:outline-none"
          />
        </div>

        {/* Carrito compartido */}
        <section className="rounded-md border border-brand-border bg-brand-surface p-3.5">
          <div className="mb-2 flex items-center justify-between border-b border-brand-border pb-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-espresso">
              <ShoppingCart className="h-3.5 w-3.5 text-brand-copper" />
              En caja ({carrito.items.length})
            </span>
            <span className="font-mono text-sm font-bold tabular-nums text-brand-espresso">
              ${carrito.total.toLocaleString('es-AR')}
            </span>
          </div>

          {carrito.items.length === 0 ? (
            <p className="py-3 text-center text-xs text-brand-muted">
              Carrito vacío. Tocá un producto abajo para enviarlo a caja.
            </p>
          ) : (
            <div className="divide-y divide-brand-border/70">
              {carrito.items.map((it) => (
                <div key={it.producto_id} className="flex items-center justify-between py-2">
                  <div className="min-w-0 flex-1 pr-2">
                    <p className="truncate text-xs font-medium text-brand-espresso">{it.nombre}</p>
                    <p className="font-mono text-[11px] tabular-nums text-brand-copper">
                      ${it.subtotal.toLocaleString('es-AR')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => actualizarCantidad(it.producto_id, it.cantidad - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded border border-brand-border bg-brand-canvas text-brand-espresso"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
                      {it.cantidad}
                    </span>
                    <button
                      type="button"
                      onClick={() => actualizarCantidad(it.producto_id, it.cantidad + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded border border-brand-border bg-brand-canvas text-brand-espresso"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => quitarProducto(it.producto_id)}
                      className="ml-1 p-1 text-brand-muted hover:text-brand-terracotta"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Lista de productos */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-brand-muted">
            Catálogo
          </h2>
          {productos.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-md border border-brand-border bg-brand-surface p-3"
            >
              <div className="min-w-0 flex-1 pr-3">
                <p className="truncate text-sm font-medium text-brand-espresso">{p.nombre}</p>
                <p className="font-mono text-xs tabular-nums text-brand-copper">
                  ${p.precio.toLocaleString('es-AR')}{' '}
                  <span className="text-brand-muted">· {p.codigo_barras}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  agregarProducto(p.id, 1);
                  navigator.vibrate?.(40);
                }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-copper text-white active:bg-brand-copper-hover"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
