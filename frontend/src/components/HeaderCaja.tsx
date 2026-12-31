import { useEffect, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  BatteryLow,
  Power,
  QrCode,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { BateriaInfo } from '../types/pos';
import { BrandLogo } from './BrandLogo';

interface HeaderCajaProps {
  conectado: boolean;
  clientesMoviles: number;
  onAbrirQR: () => void;
}

export function HeaderCaja({ conectado, clientesMoviles, onAbrirQR }: HeaderCajaProps) {
  const [bateria, setBateria] = useState<BateriaInfo | null>(null);
  const [hora, setHora] = useState<string>('');
  const [confirmandoApagado, setConfirmandoApagado] = useState(false);
  const [apagandoMsg, setApagandoMsg] = useState<string | null>(null);

  useEffect(() => {
    const actualizarHora = () => {
      setHora(
        new Date().toLocaleTimeString('es-AR', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    };
    actualizarHora();
    const timer = window.setInterval(actualizarHora, 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelado = false;
    const consultarBateria = async () => {
      try {
        const res = await fetch('/api/bateria');
        if (res.ok && !cancelado) {
          setBateria(await res.json());
        }
      } catch {
        // Silencioso si el servidor está reiniciando
      }
    };
    consultarBateria();
    const timer = window.setInterval(consultarBateria, 30000);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
    };
  }, []);

  const ejecutarApagado = async () => {
    try {
      const res = await fetch('/api/sistema/apagar', { method: 'POST' });
      const data = await res.json();
      setApagandoMsg(data.mensaje || 'Apagando sistema...');
      if (!data.ok) {
        window.setTimeout(() => {
          setApagandoMsg(null);
          setConfirmandoApagado(false);
        }, 3500);
      }
    } catch {
      setApagandoMsg('No se pudo contactar al servicio local de apagado.');
      window.setTimeout(() => {
        setApagandoMsg(null);
        setConfirmandoApagado(false);
      }, 3000);
    }
  };

  const renderBateria = () => {
    if (!bateria) return null;
    const baja = bateria.disponible && !bateria.cargando && bateria.porcentaje <= 20;
    const tono = baja
      ? 'border-brand-terracotta/40 bg-brand-terracotta/10 text-brand-terracotta'
      : 'border-brand-border bg-brand-canvas text-brand-ink';

    const Icono = bateria.cargando
      ? BatteryCharging
      : baja
        ? BatteryLow
        : Battery;

    return (
      <div
        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium tabular-nums ${tono}`}
        title={`Estado: ${bateria.estado} (${bateria.fuente})`}
      >
        <Icono className="h-3.5 w-3.5" />
        <span>{bateria.disponible ? `${bateria.porcentaje}%` : 'AC'}</span>
      </div>
    );
  };

  return (
    <>
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-brand-border bg-brand-surface px-5">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-11 w-11 border border-brand-border" />
          <div>
            <h1 className="text-base font-semibold tracking-tight text-brand-espresso">
              Buen Día Capilla
            </h1>
            <p className="text-[11px] uppercase tracking-wider text-brand-muted">
              Punto de Venta · Caja Principal
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Estado de conexión */}
          <div
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
              conectado
                ? 'border-brand-border bg-brand-canvas text-brand-olive'
                : 'border-brand-terracotta/40 bg-brand-terracotta/10 text-brand-terracotta'
            }`}
          >
            {conectado ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{conectado ? 'Conectado' : 'Sin conexión'}</span>
          </div>

          {/* Vinculación QR */}
          <button
            type="button"
            onClick={onAbrirQR}
            className="flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-surface px-3 py-1.5 text-xs font-medium text-brand-espresso transition-colors hover:border-brand-border-strong hover:bg-brand-subtle"
            title="Vincular celular por QR (F4)"
          >
            <QrCode className="h-3.5 w-3.5 text-brand-copper" />
            <span>Vincular móvil</span>
            {clientesMoviles > 0 && (
              <span className="ml-0.5 flex items-center gap-0.5 rounded bg-brand-mist/40 px-1.5 py-0.5 text-[10px] font-semibold text-brand-slate">
                <Smartphone className="h-3 w-3" />
                {clientesMoviles}
              </span>
            )}
            <kbd className="ml-1 hidden rounded border border-brand-border bg-brand-canvas px-1 text-[10px] text-brand-muted sm:inline">
              F4
            </kbd>
          </button>

          <div className="mx-1 h-5 w-px bg-brand-border" />

          {/* Indicador de batería */}
          {renderBateria()}

          {/* Hora local */}
          <span className="rounded-md border border-brand-border bg-brand-canvas px-2.5 py-1.5 font-mono text-xs font-medium tabular-nums text-brand-espresso">
            {hora}
          </span>

          {/* Botón Apagar Sistema */}
          <button
            type="button"
            onClick={() => setConfirmandoApagado(true)}
            className="flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-surface px-2.5 py-1.5 text-xs font-medium text-brand-ink transition-colors hover:border-brand-terracotta/50 hover:bg-brand-terracotta/10 hover:text-brand-terracotta"
            title="Apagar equipo de forma segura"
          >
            <Power className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Apagar</span>
          </button>
        </div>
      </header>

      {/* Modal de confirmación de apagado */}
      {confirmandoApagado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-espresso/45 p-4">
          <div className="w-full max-w-sm rounded-lg border border-brand-border bg-brand-surface p-6 shadow-lg">
            <div className="mb-2 flex items-center gap-2.5 text-brand-espresso">
              <Power className="h-5 w-5 text-brand-terracotta" />
              <h2 className="text-base font-semibold">Apagar sistema</h2>
            </div>
            <p className="mb-5 text-sm leading-relaxed text-brand-ink">
              Se cerrará la sesión de caja y se ejecutará el apagado seguro del equipo.
            </p>
            {apagandoMsg && (
              <div className="mb-4 rounded-md border border-brand-ochre/40 bg-brand-subtle px-3 py-2 text-xs text-brand-espresso">
                {apagandoMsg}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmandoApagado(false)}
                className="rounded-md border border-brand-border bg-brand-surface px-4 py-2 text-xs font-medium text-brand-ink hover:bg-brand-subtle"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={ejecutarApagado}
                className="rounded-md bg-brand-terracotta px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                Confirmar apagado
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
