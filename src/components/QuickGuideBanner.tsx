import React from 'react';
import { CheckCircle2, Compass, X } from 'lucide-react';
import type { ModuleId } from '../types/domain';
import { getLocalTodayKey } from '../services/storage';

interface QuickGuideBannerProps {
  firstUseAt?: string;
  guideDismissed?: boolean;
  guideMinimizedDate?: string;
  onMinimizeToday: () => void;
  onDismissForever: () => void;
  onNavigate: (module: ModuleId) => void;
}

const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

export function shouldShowQuickGuide(
  firstUseAt?: string,
  guideDismissed?: boolean,
  guideMinimizedDate?: string,
): boolean {
  if (guideDismissed) return false;
  if (guideMinimizedDate && guideMinimizedDate === getLocalTodayKey()) return false;
  if (!firstUseAt) return true;
  const startMs = new Date(firstUseAt).getTime();
  if (Number.isNaN(startMs)) return true;
  return Date.now() - startMs <= SEVENTY_TWO_HOURS_MS;
}

export function QuickGuideBanner({
  firstUseAt,
  guideDismissed,
  guideMinimizedDate,
  onMinimizeToday,
  onDismissForever,
  onNavigate,
}: QuickGuideBannerProps) {
  if (!shouldShowQuickGuide(firstUseAt, guideDismissed, guideMinimizedDate)) {
    return null;
  }

  const steps: Array<{ num: string; text: string; module: ModuleId }> = [
    {
      num: '1',
      text: 'Abre la caja con el sencillo inicial.',
      module: 'cash',
    },
    {
      num: '2',
      text: 'Vende en Barra Rápida o elige una mesa (si quieres pon el nombre del cliente).',
      module: 'pos',
    },
    {
      num: '3',
      text: 'Toca las bebidas o escanea el código y presiona Cobrar.',
      module: 'pos',
    },
    {
      num: '4',
      text: 'Al final del día cierra la caja y mira cuánto ganaste.',
      module: 'cash',
    },
  ];

  return (
    <section
      aria-label="Guía rápida"
      className="surface-card rounded-2xl p-3.5 sm:p-4 mb-3.5 border-[#C89F46]/30"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-black/8 dark:border-white/8">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-[#8A5E14] dark:text-[#F1D99A] shrink-0" />
          <h2 className="text-xs sm:text-sm font-semibold font-display text-[#181512] dark:text-[#F6F2E8]">
            Cómo usar el bar en 4 pasos
          </h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onMinimizeToday}
            className="btn-tactile px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#191C24] text-xs font-semibold text-[#5A5246] dark:text-[#E2DAC8] whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#8A5E14] dark:text-[#F1D99A]" />
              Entendido
            </span>
          </button>
          <button
            type="button"
            onClick={onDismissForever}
            className="btn-tactile px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#6D6557] dark:text-[#ACA391] hover:text-[#181512] dark:hover:text-[#F6F2E8] shadow-none whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-1">
              <X className="w-3.5 h-3.5" />
              Ya sé usarla
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3">
        {steps.map((s) => (
          <button
            key={s.num}
            type="button"
            onClick={() => onNavigate(s.module)}
            className="btn-tactile text-left p-2.5 rounded-xl bg-white/80 dark:bg-[#0F1116] border border-black/8 dark:border-white/8 hover:border-[#C89F46]/45 flex items-start gap-2.5"
          >
            <span className="w-6 h-6 rounded-lg bg-[#C89F46]/18 text-[#8A5E14] dark:text-[#F1D99A] text-xs font-mono font-bold flex items-center justify-center shrink-0">
              {s.num}
            </span>
            <span className="text-xs text-[#2D2820] dark:text-[#E4DDCE] leading-snug">
              {s.text}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
