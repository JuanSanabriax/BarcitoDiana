import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  detail?: string;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface UiFeedbackContextValue {
  showToast: (title: string, kind?: ToastKind, detail?: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const UiFeedbackContext = createContext<UiFeedbackContextValue | null>(null);

export function useUiFeedback(): UiFeedbackContextValue {
  const ctx = useContext(UiFeedbackContext);
  if (!ctx) {
    return {
      showToast: () => {},
      confirm: async () => true,
    };
  }
  return ctx;
}

export function UiFeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const showToast = useCallback((title: string, kind: ToastKind = 'success', detail?: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2400);
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ options, resolve });
    });
  }, []);

  const handleCloseConfirm = (answer: boolean) => {
    if (pendingConfirm) {
      pendingConfirm.resolve(answer);
      setPendingConfirm(null);
    }
  };

  return (
    <UiFeedbackContext.Provider value={{ showToast, confirm }}>
      {children}

      {/* Minimalist Toast Stack (never blocks sticky summary bar, bottom nav, or desktop POS controls) */}
      <div className="fixed top-14 left-1/2 -translate-x-1/2 lg:top-auto lg:bottom-5 lg:left-auto lg:right-5 lg:translate-x-0 z-[70] flex flex-col gap-1.5 max-w-[92vw] sm:max-w-xs w-full pointer-events-none">
        {toasts.map((t) => {
          const icon =
            t.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : t.kind === 'error' ? (
              <XCircle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
            ) : t.kind === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA] shrink-0 mt-0.5" />
            );

          return (
            <div
              key={t.id}
              role="status"
              className="pointer-events-auto rounded-xl border border-[#E7E5E4] dark:border-[#C89F46]/30 bg-white/95 dark:bg-[#141418]/95 backdrop-blur-sm text-[#18181B] dark:text-[#FAFAFA] px-3.5 py-2.5 flex items-start gap-2.5 shadow-lg transition-all"
            >
              {icon}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold">{t.title}</p>
                {t.detail && (
                  <p className="text-[11px] text-[#71717A] dark:text-[#B5AEA0] mt-0.5 break-words">
                    {t.detail}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                aria-label="Cerrar notificación"
                className="text-[#71717A] hover:text-[#18181B] dark:hover:text-[#FAFAFA]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirmation Modal */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-md border shrink-0 ${
                  pendingConfirm.options.danger
                    ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400'
                    : 'border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-[#9A3412]'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                  {pendingConfirm.options.title}
                </h3>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                  {pendingConfirm.options.message}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E7E5E4] dark:border-[#27272A]">
              <button
                type="button"
                onClick={() => handleCloseConfirm(false)}
                className="px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                {pendingConfirm.options.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="button"
                onClick={() => handleCloseConfirm(true)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium text-white ${
                  pendingConfirm.options.danger
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-[#9A3412] hover:bg-[#7C2D12]'
                }`}
              >
                {pendingConfirm.options.confirmLabel || 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </UiFeedbackContext.Provider>
  );
}
