import React, { useCallback, useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';
import { DEFAULT_PIN_HASH } from '../data/seedData';
import type { Employee, StaffSystemRole } from '../types/domain';
import { hashPinSha256 } from '../utils/crypto';
import { BrandLogo } from './BrandLogo';

export interface UnlockedStaffSession {
  name: string;
  role: StaffSystemRole;
  employeeId?: string;
}

interface PinLockModalProps {
  businessName: string;
  logoMediaId?: string;
  expectedPinHash: string;
  quickPinRolesEnabled?: boolean;
  employees?: Employee[];
  onUnlock: (session: UnlockedStaffSession) => void;
}

export function PinLockModal({
  businessName,
  logoMediaId,
  expectedPinHash,
  quickPinRolesEnabled = false,
  employees = [],
  onUnlock,
}: PinLockModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const effectiveExpectedHash = expectedPinHash || DEFAULT_PIN_HASH;
  const staffWithPin = quickPinRolesEnabled
    ? employees.filter((e) => e.status === 'activo' && Boolean(e.quickPinHash))
    : [];

  const verifyPin = useCallback(
    async (candidate: string) => {
      if (candidate.length < 4 || checking) return;
      setChecking(true);
      try {
        const digest = await hashPinSha256(candidate);
        if (digest && digest === effectiveExpectedHash) {
          setError('');
          onUnlock({ name: 'Propietario', role: 'Administrador' });
          return;
        }
        if (digest && staffWithPin.length > 0) {
          const matchedEmp = staffWithPin.find((emp) => emp.quickPinHash === digest);
          if (matchedEmp) {
            setError('');
            onUnlock({
              name: matchedEmp.fullName,
              role: matchedEmp.systemRole || 'Cajero',
              employeeId: matchedEmp.id,
            });
            return;
          }
        }
        setError('PIN incorrecto. Intenta de nuevo.');
        setPin('');
      } finally {
        setChecking(false);
      }
    },
    [checking, effectiveExpectedHash, onUnlock, staffWithPin],
  );

  const appendDigit = (digit: string) => {
    if (pin.length >= 4 || checking) return;
    setError('');
    const next = `${pin}${digit}`;
    setPin(next);
    if (next.length === 4) {
      void verifyPin(next);
    }
  };

  const removeDigit = () => {
    if (checking) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        removeDigit();
      } else if (e.key === 'Enter' && pin.length === 4) {
        e.preventDefault();
        void verifyPin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4"
      style={{
        background:
          'radial-gradient(ellipse 760px 440px at 50% 18%, rgba(200, 159, 70, 0.16), transparent 65%), linear-gradient(180deg, #0D0F14 0%, #07080B 100%)',
      }}
    >
      <div className="surface-card max-w-sm w-full rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-black/10 dark:border-white/8 flex items-center justify-between">
          <BrandLogo
            logoMediaId={logoMediaId}
            businessName={businessName}
            subtitle="Entrada al bar"
          />
          <span className="w-9 h-9 rounded-xl bg-[#C89F46]/14 border border-[#C89F46]/35 flex items-center justify-center text-[#8A5E14] dark:text-[#F1D99A]">
            <Lock className="w-4 h-4" />
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verifyPin(pin);
          }}
          className="p-6 space-y-5"
        >
          <div className="text-center space-y-1">
            <h1 className="text-xl font-semibold font-display text-[#181512] dark:text-[#F6F2E8]">
              Ingresa tu PIN
            </h1>
            <p className="text-xs text-[#6D6557] dark:text-[#ACA391]">
              Toca los 4 números para abrir
            </p>
          </div>

          <div
            className="flex items-center justify-center gap-4 py-1"
            aria-label={`PIN ingresado: ${pin.length} de 4 dígitos`}
          >
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length;
              return (
                <span
                  key={idx}
                  className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                    filled
                      ? 'bg-[#D6AC4F] border-[#F6E2A8] scale-110 shadow-[0_0_12px_rgba(214,172,79,0.65)]'
                      : 'border-[#C89F46]/40 bg-black/5 dark:bg-black/40'
                  }`}
                />
              );
            })}
          </div>

          <input
            id="pin-unlock-input"
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
              setError('');
              setPin(digits);
              if (digits.length === 4) {
                void verifyPin(digits);
              }
            }}
            aria-label="PIN de 4 dígitos"
            className="sr-only"
          />

          {error && (
            <p className="text-center text-xs font-semibold text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="grid grid-cols-3 gap-3">
            {keys.map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendDigit(digit)}
                className="keypad-btn h-14 rounded-xl text-xl font-mono font-bold text-[#181512] dark:text-[#F6F2E8]"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setError('');
                setPin('');
              }}
              className="keypad-btn h-14 rounded-xl text-xs font-semibold text-[#6D6557] dark:text-[#ACA391]"
            >
              Limpiar
            </button>
            <button
              type="button"
              onClick={() => appendDigit('0')}
              className="keypad-btn h-14 rounded-xl text-xl font-mono font-bold text-[#181512] dark:text-[#F6F2E8]"
            >
              0
            </button>
            <button
              type="button"
              onClick={removeDigit}
              aria-label="Borrar último dígito"
              className="keypad-btn h-14 rounded-xl flex items-center justify-center text-[#524A3E] dark:text-[#E2DAC8]"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          <button
            type="submit"
            disabled={checking || pin.length < 4}
            className="btn-primary w-full py-3.5 px-4 rounded-xl text-sm font-bold disabled:opacity-45 flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{checking ? 'Abriendo...' : 'Entrar'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
