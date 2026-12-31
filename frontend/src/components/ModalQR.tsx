import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw, X } from 'lucide-react';
import type { SesionQR } from '../types/pos';
import { BrandLogo } from './BrandLogo';

interface ModalQRProps {
  abierto: boolean;
  clientesMoviles: number;
  onCerrar: () => void;
}

export function ModalQR({ abierto, clientesMoviles, onCerrar }: ModalQRProps) {
  const [sesion, setSesion] = useState<SesionQR | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generarSesion = async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch('/api/qr/sesion', { method: 'POST' });
      if (!res.ok) throw new Error('No se pudo generar la sesión QR');
      setSesion(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error generando QR');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (abierto && !sesion) {
      generarSesion();
    }
  }, [abierto]);

  if (!abierto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-9 w-9 ring-1 ring-amber-500/40" priority={false} />
            <h2 className="text-lg font-bold text-white">Vincular Celular (LAN)</h2>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-sm text-slate-300">
          Escaneá este QR desde un celular conectado al mismo Wi-Fi para sumar productos al carrito en tiempo real sin instalar apps.
        </p>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="flex flex-col items-center rounded-xl bg-white p-5">
          {cargando || !sesion ? (
            <div className="flex h-52 w-52 items-center justify-center text-sm text-slate-500">
              Generando código QR...
            </div>
          ) : (
            <QRCodeSVG value={sesion.url_movil} size={210} level="M" />
          )}
        </div>

        {sesion && (
          <div className="mt-4 space-y-2 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>IP Local detectada:</span>
              <span className="font-mono font-semibold text-emerald-400">
                {sesion.ip_local}:{sesion.puerto}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Celulares conectados:</span>
              <span className="font-semibold text-sky-400">{clientesMoviles}</span>
            </div>
            <div className="truncate font-mono text-[11px] text-slate-500" title={sesion.url_movil}>
              {sesion.url_movil}
            </div>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between">
          <button
            type="button"
            onClick={generarSesion}
            disabled={cargando}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${cargando ? 'animate-spin' : ''}`} />
            Nuevo token
          </button>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            Listo (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
