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
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-6 text-center text-slate-200">
        <BrandLogo className="mb-4 h-24 w-24 rounded-2xl ring-2 ring-amber-500/40" />
        <WifiOff className="mb-2 h-8 w-8 text-red-400" />
        <h1 className="text-xl font-bold text-white">Sesión QR inválida o expirada</h1>
        <p className="mt-2 max-w-xs text-sm text-slate-400">
          Volvé a escanear el código QR desde la pantalla de la caja principal (tecla F4).
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 pb-24 text-slate-100">
      {/* Cabecera móvil */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <BrandLogo className="h-9 w-9 ring-1 ring-amber-500/40" />
          <div>
            <h1 className="text-base font-bold leading-tight text-white">Buen Día Capilla</h1>
            <p className="text-[11px] text-slate-400">Escáner Móvil · Carrito en vivo</p>
          </div>
        </div>
        <div
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
            conectado ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400'
          }`}
        >
          {conectado ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span>{conectado ? 'Vinculado' : 'Offline'}</span>
        </div>
      </header>

      {aviso && (
        <div className="bg-amber-500 px-4 py-2 text-center text-xs font-bold text-slate-950">
          {aviso}
        </div>
      )}

      <div className="space-y-4 p-4">
        {/* Botón escáner cámara */}
        <div>
          <button
            type="button"
            onClick={camaraActiva ? detenerCamara : iniciarCamara}
            className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold ${
              camaraActiva
                ? 'bg-red-600 text-white'
                : 'bg-sky-600 text-white active:bg-sky-500'
            }`}
          >
            {camaraActiva ? <CameraOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
            {camaraActiva ? 'Detener escáner' : 'Escanear código con cámara'}
          </button>

          {camaraActiva && (
            <div className="mt-2 overflow-hidden rounded-xl border border-sky-500/40 bg-black">
              <video ref={videoRef} playsInline muted className="h-48 w-full object-cover" />
            </div>
          )}
        </div>

        {/* Buscador rápido */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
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
            className="w-full rounded-xl border border-slate-700 bg-slate-900 py-3 pl-9 pr-4 text-sm text-white placeholder-slate-400 focus:border-amber-500 focus:outline-none"
          />
        </div>

        {/* Carrito compartido */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-bold text-amber-400">
              <ShoppingCart className="h-4 w-4" />
              Carrito en Caja ({carrito.items.length})
            </span>
            <span className="font-mono text-base font-extrabold text-white">
              ${carrito.total.toLocaleString('es-AR')}
            </span>
          </div>

          {carrito.items.length === 0 ? (
            <p className="py-3 text-center text-xs text-slate-500">
              Carrito vacío. Tocá un producto abajo para enviarlo a la caja.
            </p>
          ) : (
            <div className="space-y-2">
              {carrito.items.map((it) => (
                <div
                  key={it.producto_id}
                  className="flex items-center justify-between rounded-lg bg-slate-950 px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <p className="truncate text-xs font-semibold text-white">{it.nombre}</p>
                    <p className="font-mono text-[11px] text-amber-400">
                      ${it.subtotal.toLocaleString('es-AR')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => actualizarCantidad(it.producto_id, it.cantidad - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded bg-slate-800 text-slate-200"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center font-mono text-xs font-bold">
                      {it.cantidad}
                    </span>
                    <button
                      type="button"
                      onClick={() => actualizarCantidad(it.producto_id, it.cantidad + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded bg-slate-800 text-slate-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => quitarProducto(it.producto_id)}
                      className="ml-1 p-1 text-slate-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Lista de productos para agregar */}
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Productos
          </h2>
          {productos.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-3"
            >
              <div className="min-w-0 flex-1 pr-3">
                <p className="truncate text-sm font-semibold text-white">{p.nombre}</p>
                <p className="font-mono text-xs text-amber-400">
                  ${p.precio.toLocaleString('es-AR')} · {p.codigo_barras}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  agregarProducto(p.id, 1);
                  navigator.vibrate?.(40);
                }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 active:bg-amber-400"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
