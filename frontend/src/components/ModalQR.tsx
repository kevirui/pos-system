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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-espresso/45 p-4">
      <div className="w-full max-w-md rounded-lg border border-brand-border bg-brand-surface p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between border-b border-brand-border pb-3">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-9 w-9 border border-brand-border" />
            <div>
              <h2 className="text-base font-semibold text-brand-espresso">
                Vincular dispositivo móvil
              </h2>
              <p className="text-[11px] text-brand-muted">Red local (LAN) · Sin aplicaciones</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-md p-1.5 text-brand-muted hover:bg-brand-subtle hover:text-brand-espresso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-brand-ink">
          Escaneá este código desde un celular en la misma red Wi-Fi para sumar productos al carrito de caja en tiempo real.
        </p>

        {error && (
          <div className="mb-4 rounded-md border border-brand-terracotta/40 bg-brand-terracotta/10 p-3 text-xs text-brand-terracotta">
            {error}
          </div>
        )}

        <div className="flex flex-col items-center rounded-md border border-brand-border bg-white p-5">
          {cargando || !sesion ? (
            <div className="flex h-52 w-52 items-center justify-center text-xs text-brand-muted">
              Generando código QR...
            </div>
          ) : (
            <QRCodeSVG value={sesion.url_movil} size={204} level="M" fgColor="#2D1F10" />
          )}
        </div>

        {sesion && (
          <div className="mt-4 space-y-1.5 rounded-md border border-brand-border bg-brand-canvas p-3 text-xs">
            <div className="flex justify-between text-brand-ink">
              <span>Dirección local</span>
              <span className="font-mono font-medium text-brand-espresso">
                {sesion.ip_local}:{sesion.puerto}
              </span>
            </div>
            <div className="flex justify-between text-brand-ink">
              <span>Dispositivos activos</span>
              <span className="font-medium text-brand-slate">{clientesMoviles}</span>
            </div>
            <div
              className="truncate border-t border-brand-border pt-1.5 font-mono text-[11px] text-brand-muted"
              title={sesion.url_movil}
            >
              {sesion.url_movil}
            </div>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between">
          <button
            type="button"
            onClick={generarSesion}
            disabled={cargando}
            className="flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-surface px-3 py-2 text-xs font-medium text-brand-ink hover:bg-brand-subtle"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${cargando ? 'animate-spin' : ''}`} />
            Renovar token
          </button>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-md bg-brand-espresso px-4 py-2 text-xs font-semibold text-brand-cream hover:opacity-90"
          >
            Cerrar (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
