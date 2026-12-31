import { useEffect, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  BatteryLow,
  Power,
  QrCode,
  Smartphone,
  Store,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { BateriaInfo } from '../types/pos';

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
    const color = baja
      ? 'text-red-400 border-red-500/40 bg-red-950/50'
      : bateria.cargando
        ? 'text-emerald-400 border-emerald-500/30 bg-emerald-950/40'
        : 'text-slate-200 border-slate-700 bg-slate-800/80';

    const Icono = bateria.cargando
      ? BatteryCharging
      : baja
        ? BatteryLow
        : Battery;

    return (
      <div
        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${color}`}
        title={`Estado: ${bateria.estado} (${bateria.fuente})`}
      >
        <Icono className="h-4 w-4" />
        <span>{bateria.disponible ? `${bateria.porcentaje}%` : 'AC'}</span>
      </div>
    );
  };

  return (
    <>
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900 px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold leading-tight text-white">
              Buen Día Capilla
            </h1>
            <p className="text-[11px] text-slate-400">POS Local-First · Caja Principal</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Estado WebSocket */}
          <div
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
              conectado
                ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-400'
                : 'border-red-500/40 bg-red-950/50 text-red-400'
            }`}
          >
            {conectado ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{conectado ? 'En línea' : 'Reconectando'}</span>
          </div>

          {/* Celulares vinculados + Botón QR (F4) */}
          <button
            type="button"
            onClick={onAbrirQR}
            className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-950/50 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-900/60"
            title="Vincular celular por QR (F4)"
          >
            <QrCode className="h-4 w-4" />
            <span>QR Celular</span>
            {clientesMoviles > 0 && (
              <span className="ml-0.5 flex items-center gap-0.5 rounded bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                <Smartphone className="h-3 w-3" />
                {clientesMoviles}
              </span>
            )}
            <kbd className="ml-1 hidden rounded bg-slate-800 px-1 text-[10px] text-slate-400 sm:inline">
              F4
            </kbd>
          </button>

          {/* Indicador de batería (reemplaza barra i3bar/polybar) */}
          {renderBateria()}

          {/* Hora local */}
          <span className="rounded-lg bg-slate-800 px-2.5 py-1 font-mono text-xs font-semibold text-slate-200">
            {hora}
          </span>

          {/* Botón Apagar Sistema */}
          <button
            type="button"
            onClick={() => setConfirmandoApagado(true)}
            className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-900/70"
            title="Apagar netbook de forma segura"
          >
            <Power className="h-4 w-4" />
            <span className="hidden md:inline">Apagar</span>
          </button>
        </div>
      </header>

      {/* Modal de confirmación de apagado */}
      {confirmandoApagado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-3 flex items-center gap-3 text-red-400">
              <Power className="h-6 w-6" />
              <h2 className="text-lg font-bold text-white">¿Apagar el sistema?</h2>
            </div>
            <p className="mb-5 text-sm text-slate-300">
              Se cerrará la caja y se ejecutará la secuencia segura de apagado del equipo.
            </p>
            {apagandoMsg && (
              <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-950/50 p-3 text-xs text-amber-200">
                {apagandoMsg}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmandoApagado(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={ejecutarApagado}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500"
              >
                Sí, apagar ahora
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
