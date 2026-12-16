import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Error inesperado' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#FAF9F6] dark:bg-[#12100E] text-[#1C1917] dark:text-[#FAFAF9]">
          <div className="max-w-md w-full bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-4">
            <h1 className="text-xl font-bold font-display">Ocurrió un inconveniente</h1>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Se detectó un problema al procesar la operación. Puedes recargar la aplicación sin perder tus datos locales.
            </p>
            <p className="text-xs font-mono bg-stone-100 dark:bg-stone-800 p-3 rounded-lg break-all text-red-700 dark:text-red-400">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium transition-colors"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
