import React from 'react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary:', error, info);
  }

  private handleClearCacheAndReload = () => {
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
    try {
      sessionStorage.clear();
    } catch {
      // ignore
    }
    try {
      if ('caches' in window && typeof window.caches.keys === 'function') {
        void window.caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false))))
          .catch(() => undefined);
      }
      if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
        void navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister().catch(() => false))))
          .catch(() => undefined);
      }
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      window.location.reload();
    }, 120);
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#0D0E10] text-[#F4F3EF]">
          <div className="max-w-sm w-full bg-[#151619] border border-white/10 rounded-xl p-6 space-y-4 text-center">
            <h1 className="text-lg font-semibold font-display text-[#F4F3EF]">
              Ocurrió un error inesperado
            </h1>
            <p className="text-sm text-[#A1A1AA]">
              Recarga la página para continuar trabajando.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full py-2.5 px-4 rounded-lg bg-[#C89F46] hover:bg-[#D4AC53] text-[#0D0E10] text-sm font-semibold transition-colors cursor-pointer"
              >
                Recargar
              </button>
              <button
                type="button"
                onClick={this.handleClearCacheAndReload}
                className="w-full py-2 px-4 rounded-lg border border-white/10 hover:border-white/25 text-[#A1A1AA] hover:text-[#F4F3EF] text-xs font-medium transition-colors cursor-pointer"
              >
                Limpiar caché local
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
