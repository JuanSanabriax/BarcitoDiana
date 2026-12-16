import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  DatabaseBackup,
  KeyRound,
  LogOut,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppState, CostingMethod, SaveStatus } from '../types/domain';
import { createEmptyState } from '../data/seedData';
import { hashPinSha256 } from '../utils/crypto';
import {
  loadCustomFirebaseConfig,
  saveCustomFirebaseConfig,
  type CustomFirebaseCredentials,
} from '../services/storage';
import { isUsingCustomFirebase } from '../services/firebaseClient';
import { SaveStatusBadge } from './SidebarNav';

interface SettingsViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  user: User | null;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  syncStatus: string;
  saveStatus: SaveStatus;
  onRefreshFirebaseConfig: () => void;
}

export function SettingsView({
  state,
  onUpdateState,
  user,
  onSignInGoogle,
  onSignOut,
  onSyncNow,
  syncStatus,
  saveStatus,
  onRefreshFirebaseConfig,
}: SettingsViewProps) {
  const [pinEnabled, setPinEnabled] = useState(state.config.pinEnabled);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [costMethod, setCostMethod] = useState<CostingMethod>(state.config.costingMethod);
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);
  const [savedMsg, setSavedMsg] = useState('');

  // Custom Firebase JSON credentials
  const [showFirebaseConfig, setShowFirebaseConfig] = useState(false);
  const [firebaseJson, setFirebaseJson] = useState(() => {
    const existing = loadCustomFirebaseConfig();
    return existing ? JSON.stringify(existing, null, 2) : '';
  });
  const [firebaseMsg, setFirebaseMsg] = useState('');

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');

    let nextPinHash = state.config.pinHash;
    if (pinEnabled) {
      if (pinInput.trim()) {
        if (!/^\d{4}$/.test(pinInput.trim())) {
          setPinError('El PIN debe tener exactamente 4 dígitos numéricos.');
          return;
        }
        nextPinHash = await hashPinSha256(pinInput.trim());
      } else if (!nextPinHash) {
        setPinError('Ingresa un PIN de 4 dígitos para activar el bloqueo.');
        return;
      }
    } else {
      nextPinHash = '';
    }

    onUpdateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        pinEnabled,
        pinHash: nextPinHash,
        costingMethod: costMethod,
        updatedAt: new Date().toISOString(),
      },
    }));
    setPinInput('');
    setSavedMsg('Preferencias guardadas con PIN cifrado (SHA-256).');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  const handleSaveFirebaseJson = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(firebaseJson) as Partial<CustomFirebaseCredentials>;
      if (!parsed.apiKey || !parsed.authDomain || !parsed.projectId || !parsed.appId) {
        setFirebaseMsg('El JSON debe incluir apiKey, authDomain, projectId y appId.');
        return;
      }
      saveCustomFirebaseConfig(parsed as CustomFirebaseCredentials);
      onRefreshFirebaseConfig();
      setFirebaseMsg('Credenciales personalizadas aplicadas. Ahora puedes iniciar sesión con Google.');
    } catch {
      setFirebaseMsg('JSON inválido. Revisa la sintaxis antes de guardar.');
    }
  };

  const handleClearFirebaseJson = () => {
    saveCustomFirebaseConfig(null);
    setFirebaseJson('');
    onRefreshFirebaseConfig();
    setFirebaseMsg('Se restauró el conector Firebase predeterminado.');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Configuración de {state.config.businessName}
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Seguridad con PIN de 4 dígitos, método de costeo, sincronización en la nube y reinicio
          </p>
        </div>
        <SaveStatusBadge status={saveStatus} />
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
                onChange={(e) => {
                  setPinEnabled(e.target.checked);
                  setPinError('');
                }}
                className="w-4 h-4 accent-amber-700"
              />
              <span>Activar bloqueo opcional con PIN de 4 dígitos (cifrado SHA-256)</span>
            </label>

            {pinEnabled && (
              <div className="max-w-xs space-y-1">
                <label htmlFor="pin-code-input" className="block text-xs text-stone-500">
                  {state.config.pinHash
                    ? 'Nuevo PIN de 4 dígitos (deja vacío para mantener el actual)'
                    : 'Define tu PIN numérico de 4 dígitos'}
                </label>
                <input
                  id="pin-code-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder={state.config.pinHash ? '•••• (configurado)' : 'Ej. 4821'}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
            )}
            {pinError && <p className="text-xs text-red-700 dark:text-red-400">{pinError}</p>}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium"
          >
            Guardar Preferencias
          </button>
          {savedMsg && (
            <span className="text-xs text-green-700 dark:text-green-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savedMsg}
            </span>
          )}
        </div>
      </form>

      {/* Firebase Cloud Sync */}
      <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-base font-semibold font-display">
              Sincronización en la Nube (Firebase Firestore)
            </h3>
          </div>
          {isUsingCustomFirebase() && (
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              Proyecto propio activo
            </span>
          )}
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Cada cambio se guarda automáticamente en este dispositivo. Al conectar tu cuenta de Google, tus datos se publican y sincronizan en tiempo real entre celular y computadora.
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
              Publicar ahora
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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSignInGoogle}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              <Cloud className="w-4 h-4 text-amber-700" />
              <span>Conectar Google para sincronizar en la nube</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFirebaseConfig((v) => !v)}
              className="px-3 py-2.5 rounded-xl text-xs font-medium text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              {showFirebaseConfig ? 'Ocultar credenciales JSON' : 'Usar mi propio proyecto Firebase'}
            </button>
          </div>
        )}

        {showFirebaseConfig && (
          <form
            onSubmit={handleSaveFirebaseJson}
            className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-3"
          >
            <label htmlFor="custom-firebase-json" className="block text-xs font-semibold">
              Pega aquí el objeto JSON de configuración web de Firebase (`apiKey`, `authDomain`, `projectId`, `appId`, opcional `firestoreDatabaseId`)
            </label>
            <textarea
              id="custom-firebase-json"
              rows={5}
              value={firebaseJson}
              onChange={(e) => setFirebaseJson(e.target.value)}
              placeholder={'{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "...",\n  "appId": "..."\n}'}
              className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1C1917] font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-amber-700 text-white text-xs font-semibold"
              >
                Guardar credenciales Firebase
              </button>
              {isUsingCustomFirebase() && (
                <button
                  type="button"
                  onClick={handleClearFirebaseJson}
                  className="px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs"
                >
                  Volver al proyecto por defecto
                </button>
              )}
            </div>
            {firebaseMsg && (
              <p className="text-xs text-amber-700 dark:text-amber-400">{firebaseMsg}</p>
            )}
          </form>
        )}

        {syncStatus && <p className="text-xs text-amber-700 dark:text-amber-400">{syncStatus}</p>}
      </div>

      {/* Double Confirmation Reset Business to Zero */}
      <div className="bg-white dark:bg-[#1C1917] border border-red-200 dark:border-red-900/50 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
          <DatabaseBackup className="w-4 h-4" />
          <h3 className="text-base font-semibold font-display">
            Restablecer negocio en cero
          </h3>
        </div>
        <p className="text-xs text-stone-600 dark:text-stone-400">
          Esta acción limpia por completo productos, ventas, caja, clientes, proveedores, envases y configuración tributaria para comenzar desde cero. Descarga un respaldo JSON antes si deseas conservar historial.
        </p>

        {resetStep === 0 && (
          <button
            type="button"
            onClick={() => setResetStep(1)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Restablecer negocio en cero</span>
          </button>
        )}

        {resetStep === 1 && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2.5">
            <p className="text-xs font-semibold text-red-800 dark:text-red-300">
              Confirmación 1 de 2: Se borrarán todos los registros actuales del negocio.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setResetStep(2)}
                className="px-3.5 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold"
              >
                Continuar con el reinicio
              </button>
              <button
                type="button"
                onClick={() => setResetStep(0)}
                className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {resetStep === 2 && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 space-y-2.5">
            <p className="text-xs font-bold text-red-800 dark:text-red-300">
              Confirmación final (2 de 2): ¿Seguro que deseas dejar Barcito de Diana 100% en cero?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateState(() => createEmptyState());
                  setResetStep(0);
                }}
                className="px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
              >
                Sí, borrar todo y dejar en cero
              </button>
              <button
                type="button"
                onClick={() => setResetStep(0)}
                className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
