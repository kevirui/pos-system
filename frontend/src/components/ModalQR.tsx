import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw, X } from 'lucide-react';
import type { SesionQR } from '../types/pos';

interface ModalQRProps {
  abierto: boolean;
  onCerrar: () => void;
}

export function ModalQR({ abierto, onCerrar }: ModalQRProps) {
  const [sesion, setSesion] = useState<SesionQR | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generarSesion = async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch('/api/qr/sesion', { method: 'POST' });
      if (!res.ok) throw new Error('No se pudo cargar el código.');
      setSesion(await res.json());
    } catch {
      setError('No se pudo cargar el código.');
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-espresso/45 p-4"
      onClick={onCerrar}
    >
      <div
        className="w-full max-w-xs rounded-lg border border-brand-border bg-brand-surface p-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-brand-espresso">Conectar celular</h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="rounded-md p-1 text-brand-muted hover:bg-brand-subtle hover:text-brand-espresso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <p className="mb-3 text-center text-xs text-brand-terracotta">{error}</p>
        )}

        <div className="flex items-center justify-center rounded-md border border-brand-border bg-white p-4">
          {cargando || !sesion ? (
            <div className="flex h-52 w-52 items-center justify-center text-xs text-brand-muted">
              Cargando...
            </div>
          ) : (
            <QRCodeSVG value={sesion.url_movil} size={208} level="M" fgColor="#2D1F10" />
          )}
        </div>

        <button
          type="button"
          onClick={generarSesion}
          disabled={cargando}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-md border border-brand-border bg-brand-canvas py-2 text-xs font-medium text-brand-espresso hover:bg-brand-subtle disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${cargando ? 'animate-spin' : ''}`} />
          Recargar
        </button>
      </div>
    </div>
  );
}
