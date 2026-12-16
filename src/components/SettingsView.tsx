import React, { useState } from 'react';
import {
  Cloud,
  DatabaseBackup,
  KeyRound,
  LogOut,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppState, CostingMethod } from '../types/domain';
import { createEmptyState, createSeedState } from '../data/seedData';

interface SettingsViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  user: User | null;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  syncStatus: string;
}

export function SettingsView({
  state,
  onUpdateState,
  user,
  onSignInGoogle,
  onSignOut,
  onSyncNow,
  syncStatus,
}: SettingsViewProps) {
  const [pinEnabled, setPinEnabled] = useState(state.config.pinEnabled);
  const [pinCode, setPinCode] = useState(state.config.pinCode);
  const [costMethod, setCostMethod] = useState<CostingMethod>(state.config.costingMethod);
  const [confirmResetZero, setConfirmResetZero] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const handleSavePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        pinEnabled,
        pinCode: pinCode.trim() || '1234',
        costingMethod: costMethod,
        updatedAt: new Date().toISOString(),
      },
    }));
    setSavedMsg('Preferencias guardadas.');
    setTimeout(() => setSavedMsg(''), 2500);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
          Configuración de {state.config.businessName}
        </h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Seguridad con PIN, método de costeo, respaldo en la nube y reinicio de datos
        </p>
      </div>

      {/* General & PIN */}
      <form
        onSubmit={handleSavePrefs}
        className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          <h3 className="text-base font-semibold font-display">
            Seguridad y Método de Costeo
          </h3>
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="costing-method" className="block text-xs font-medium mb-1">
              Recálculo de costo unitario al comprar mercadería
            </label>
            <select
              id="costing-method"
              value={costMethod}
              onChange={(e) => setCostMethod(e.target.value as CostingMethod)}
              className="w-full sm:w-80 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
            >
              <option value="weighted_avg">Promedio ponderado (Recomendado)</option>
              <option value="last_cost">Último costo de compra</option>
            </select>
          </div>

          <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={pinEnabled}
                onChange={(e) => setPinEnabled(e.target.checked)}
                className="w-4 h-4 accent-amber-700"
              />
              <span>Activar bloqueo opcional con PIN al iniciar o bloquear</span>
            </label>

            {pinEnabled && (
              <div className="max-w-xs">
                <label htmlFor="pin-code-input" className="block text-xs text-stone-500 mb-1">
                  PIN numérico (ej. 4 dígitos)
                </label>
                <input
                  id="pin-code-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium"
          >
            Guardar Preferencias
          </button>
          {savedMsg && <span className="text-xs text-green-700 dark:text-green-400">{savedMsg}</span>}
        </div>
      </form>

      {/* Firebase Cloud Sync */}
      <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Cloud className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          <h3 className="text-base font-semibold font-display">
            Sincronización en la Nube (Firebase)
          </h3>
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Tus datos ya se guardan localmente en este dispositivo al instante. Conecta tu cuenta de Google para respaldarlos en la nube de Firebase.
        </p>
        {user ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
              Conectado como: <strong>{user.email}</strong>
            </span>
            <button
              type="button"
              onClick={onSyncNow}
              className="px-3.5 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold"
            >
              Respaldar en la Nube ahora
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignInGoogle}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800"
          >
            <Cloud className="w-4 h-4 text-amber-700" />
            <span>Conectar cuenta de Google para respaldo en la nube</span>
          </button>
        )}
        {syncStatus && <p className="text-xs text-amber-700 dark:text-amber-400">{syncStatus}</p>}
      </div>

      {/* Reset / Clear Demo Data */}
      <div className="bg-white dark:bg-[#1C1917] border border-red-200 dark:border-red-900/50 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
          <DatabaseBackup className="w-4 h-4" />
          <h3 className="text-base font-semibold font-display">
            Reiniciar / Borrar datos de prueba
          </h3>
        </div>
        <p className="text-xs text-stone-600 dark:text-stone-400">
          Cuando termines de probar el sistema, puedes limpiar todos los datos de demostración para empezar con tu negocio en cero, o restaurar los datos iniciales de prueba.
        </p>

        <div className="flex flex-wrap gap-3">
          {!confirmResetZero ? (
            <button
              type="button"
              onClick={() => setConfirmResetZero(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reiniciar / Borrar datos de prueba (Comenzar en cero)</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateState(() => createEmptyState());
                  setConfirmResetZero(false);
                }}
                className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold"
              >
                Sí, borrar todo y comenzar en cero
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetZero(false)}
                className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs"
              >
                Cancelar
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onUpdateState(() => createSeedState())}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar datos de prueba demo</span>
          </button>
        </div>
      </div>
    </div>
  );
}
