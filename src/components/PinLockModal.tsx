import React, { useState } from 'react';
import { Lock } from 'lucide-react';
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

  const staffWithPin = quickPinRolesEnabled
    ? employees.filter((e) => e.status === 'activo' && Boolean(e.quickPinHash))
    : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expectedPinHash && staffWithPin.length === 0) {
      onUnlock({ name: 'Propietario', role: 'Administrador' });
      return;
    }
    setChecking(true);
    try {
      const digest = await hashPinSha256(pin);
      if (digest && expectedPinHash && digest === expectedPinHash) {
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

      setError('PIN incorrecto. Verifica los 4 dígitos.');
      setPin('');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0C0C0E]/85">
      <div className="max-w-sm w-full bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between">
          <BrandLogo
            logoMediaId={logoMediaId}
            businessName={businessName}
            subtitle="Control de acceso"
          />
          <Lock className="w-4 h-4 text-[#9A3412]" />
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
              {quickPinRolesEnabled ? 'Acceso por operador' : 'Acceso protegido por PIN'}
            </h2>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Ingresa el PIN de 4 dígitos de administración
              {staffWithPin.length > 0 ? ' o de un operador autorizado.' : '.'}
            </p>
          </div>

          <div>
            <label
              htmlFor="pin-unlock-input"
              className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5"
            >
              PIN de 4 dígitos
            </label>
            <input
              id="pin-unlock-input"
              type="password"
              inputMode="numeric"
              maxLength={4}
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              className="w-full px-3.5 py-2.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-center text-lg tracking-widest text-[#18181B] dark:text-[#FAFAFA] focus:outline-none focus:border-[#9A3412]"
            />
          </div>

          {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={checking || pin.length < 4}
            className="w-full py-2.5 px-4 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-50 text-white text-xs font-medium transition-colors"
          >
            {checking ? 'Verificando...' : 'Desbloquear'}
          </button>

          {staffWithPin.length > 0 && (
            <div className="pt-3 border-t border-[#E7E5E4] dark:border-[#27272A] text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
              Operadores activos: {staffWithPin.map((e) => `${e.fullName} (${e.systemRole || 'Cajero'})`).join(' · ')}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
