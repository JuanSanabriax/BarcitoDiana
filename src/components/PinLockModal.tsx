import React, { useState } from 'react';
import { Lock } from 'lucide-react';

interface PinLockModalProps {
  expectedPin: string;
  onUnlock: () => void;
}

export function PinLockModal({ expectedPin, onUnlock }: PinLockModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin === expectedPin) {
      setError('');
      onUnlock();
    } else {
      setError('PIN incorrecto. Inténtalo nuevamente.');
      setPin('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/90 backdrop-blur-md">
      <div className="max-w-sm w-full bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="h-28 relative overflow-hidden">
          <img
            src="/src/assets/images/barcito_tavern_hero_1797461124816.jpg"
            alt="Barcito de Diana"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-end p-4">
            <span className="text-white font-display font-bold text-lg">
              Barcito de Diana
            </span>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex items-center gap-2 text-stone-700 dark:text-stone-300">
            <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h2 className="text-base font-semibold">Acceso protegido por PIN</h2>
          </div>
          <div>
            <label
              htmlFor="pin-unlock-input"
              className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5"
            >
              Ingresa tu PIN de propietario
            </label>
            <input
              id="pin-unlock-input"
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>
          {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium transition-colors"
          >
            Desbloquear sistema
          </button>
        </form>
      </div>
    </div>
  );
}
