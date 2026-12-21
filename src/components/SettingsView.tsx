import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Cloud,
  Compass,
  DatabaseBackup,
  Download,
  Edit3,
  KeyRound,
  Landmark,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { createBlankState, DEFAULT_PIN_HASH } from '../data/seedData';
import { getActiveFirebaseProjectInfo } from '../services/firebaseClient';
import { downloadTextFile, savePersistedFirstUseAt } from '../services/storage';
import type { AppState, BankAccountDef, CostingMethod, SaveStatus } from '../types/domain';
import { appendAuditLog, formatDateTime } from '../utils/accounting';
import { hashPinSha256 } from '../utils/crypto';
import { usePWAInstall } from '../utils/pwa';
import { BrandLogo } from './BrandLogo';
import { ImagePickerField } from './ImagePickerField';
import { useUiFeedback } from './ToastContext';

interface SettingsViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onSyncNow: () => Promise<void>;
  saveStatus: SaveStatus;
  lastSyncAt: string | null;
}

export function SettingsView({
  state,
  onUpdateState,
  onSyncNow,
  saveStatus,
  lastSyncAt,
}: SettingsViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [businessName, setBusinessName] = useState(state.config.businessName);
  const [logoMediaId, setLogoMediaId] = useState<string | undefined>(state.config.logoMediaId);
  const [legalName, setLegalName] = useState(state.config.legalName);
  const [ruc, setRuc] = useState(state.config.ruc);
  const [phone, setPhone] = useState(state.config.phone || '');
  const [mainAddress, setMainAddress] = useState(state.config.mainAddress);
  const [branchAddress, setBranchAddress] = useState(state.config.branchAddress);
  const [receiptFooter, setReceiptFooter] = useState(state.config.receiptFooter || '');
  const [supportContact, setSupportContact] = useState(state.config.supportContact || '');
  const [identitySaved, setIdentitySaved] = useState(false);

  // Bank Accounts CRUD
  const [bankFormOpen, setBankFormOpen] = useState(false);
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [bName, setBName] = useState('');
  const [bType, setBType] = useState('Ahorros');
  const [bNumber, setBNumber] = useState('');
  const [bHolder, setBHolder] = useState('');
  const [bHolderId, setBHolderId] = useState('');
  const [bActive, setBActive] = useState(true);

  // Security & Costing
  const [quickPinRolesEnabled, setQuickPinRolesEnabled] = useState(
    Boolean(state.config.quickPinRolesEnabled),
  );
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [costMethod, setCostMethod] = useState<CostingMethod>(state.config.costingMethod);
  const [savedMsg, setSavedMsg] = useState('');

  // Reset confirmation
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);

  const projectInfo = getActiveFirebaseProjectInfo();
  const bankAccounts = state.config.bankAccounts || [];

  const handleSaveIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = businessName.trim() || 'Barcito de Diana';
    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          config: {
            ...prev.config,
            businessName: cleanName,
            logoMediaId,
            legalName: legalName.trim(),
            ruc: ruc.trim(),
            phone: phone.trim(),
            mainAddress: mainAddress.trim(),
            branchAddress: branchAddress.trim(),
            receiptFooter: receiptFooter.trim(),
            supportContact: supportContact.trim(),
            updatedAt: new Date().toISOString(),
          },
        },
        {
          action: 'editar',
          entity: 'Identidad del Negocio',
          detail: `Actualizado "${cleanName}" · RUC ${ruc.trim() || 'S/N'}`,
        },
      ),
    );
    setIdentitySaved(true);
    showToast('Identidad del negocio guardada');
    setTimeout(() => setIdentitySaved(false), 3000);
  };

  const openNewBankModal = () => {
    setEditingBankId(null);
    setBName('');
    setBType('Ahorros');
    setBNumber('');
    setBHolder(state.config.legalName || state.config.businessName || '');
    setBHolderId(state.config.ruc || '');
    setBActive(true);
    setBankFormOpen(true);
  };

  const openEditBankModal = (acc: BankAccountDef) => {
    setEditingBankId(acc.id);
    setBName(acc.bankName);
    setBType(acc.accountType || 'Ahorros');
    setBNumber(acc.accountNumber);
    setBHolder(acc.holderName);
    setBHolderId(acc.holderId || '');
    setBActive(acc.active);
    setBankFormOpen(true);
  };

  const handleSaveBankAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim() || !bNumber.trim()) return;

    const record: BankAccountDef = {
      id: editingBankId || `bank_${Date.now()}`,
      bankName: bName.trim(),
      accountType: bType,
      accountNumber: bNumber.trim(),
      holderName: bHolder.trim() || state.config.businessName,
      holderId: bHolderId.trim(),
      active: bActive,
    };

    onUpdateState((prev) => {
      const existing = prev.config.bankAccounts || [];
      const exists = existing.some((b) => b.id === record.id);
      return appendAuditLog(
        {
          ...prev,
          config: {
            ...prev.config,
            bankAccounts: exists
              ? existing.map((b) => (b.id === record.id ? record : b))
              : [...existing, record],
            updatedAt: new Date().toISOString(),
          },
        },
        {
          action: exists ? 'editar' : 'crear',
          entity: 'Cuenta Bancaria',
          detail: `${record.bankName} (${record.accountNumber})`,
        },
      );
    });
    showToast(editingBankId ? 'Cuenta bancaria actualizada' : 'Cuenta bancaria agregada');
    setBankFormOpen(false);
  };

  const handleToggleBankActive = (acc: BankAccountDef) => {
    onUpdateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        bankAccounts: (prev.config.bankAccounts || []).map((b) =>
          b.id === acc.id ? { ...b, active: !b.active } : b,
        ),
      },
    }));
  };

  const handleDeleteBankAccount = async (acc: BankAccountDef) => {
    const ok = await confirm({
      title: `Eliminar cuenta ${acc.bankName}`,
      message: `¿Quitar la cuenta ${acc.accountNumber} de la lista de bancos habilitados?`,
      confirmLabel: 'Eliminar cuenta',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          config: {
            ...prev.config,
            bankAccounts: (prev.config.bankAccounts || []).filter((b) => b.id !== acc.id),
          },
        },
        {
          action: 'eliminar',
          entity: 'Cuenta Bancaria',
          detail: `${acc.bankName} (${acc.accountNumber})`,
        },
      ),
    );
    showToast('Cuenta bancaria eliminada', 'info');
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');

    let nextPinHash = state.config.pinHash || DEFAULT_PIN_HASH;
    if (pinInput.trim()) {
      if (!/^\d{4}$/.test(pinInput.trim())) {
        setPinError('El PIN debe tener exactamente 4 dígitos numéricos.');
        return;
      }
      nextPinHash = await hashPinSha256(pinInput.trim());
    }

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          config: {
            ...prev.config,
            pinEnabled: true,
            pinHash: nextPinHash,
            quickPinRolesEnabled,
            costingMethod: costMethod,
            updatedAt: new Date().toISOString(),
          },
        },
        {
          action: 'editar',
          entity: 'Seguridad y Costeo',
          detail: `PIN actualizado · Costeo ${costMethod}`,
        },
      ),
    );
    setPinInput('');
    setSavedMsg('PIN y preferencias guardadas correctamente.');
    showToast('Preferencias guardadas');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  const handleReactivateGuide = () => {
    const now = new Date().toISOString();
    savePersistedFirstUseAt(now);
    onUpdateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        firstUseAt: now,
        guideDismissed: false,
        guideMinimizedDate: undefined,
      },
    }));
    showToast('Guía rápida reactivada por 3 días');
  };

  const handleDownloadBackup = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `Respaldo_Barcito_de_Diana_${stamp}.json`,
      JSON.stringify(state, null, 2),
      'application/json;charset=utf-8',
    );
    showToast('Respaldo JSON descargado');
  };

  const handleInstallPwa = async () => {
    const accepted = await install();
    if (accepted) {
      showToast('Aplicación instalada en este dispositivo');
    }
  };

  const inputClass =
    'w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-sm text-[#161618] dark:text-[#F6F4EE] focus:outline-none focus:border-[#D4AF37]';

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h2 className="text-xl font-semibold font-display text-[#161618] dark:text-[#F6F4EE]">
          Configuración de {state.config.businessName}
        </h2>
        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
          Datos del negocio, cuentas bancarias, PIN y sincronización
        </p>
      </div>

      {/* 1. Business Identity */}
      <form onSubmit={handleSaveIdentity} className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5DFD2] dark:border-[#D4AF37]/15">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#9A6B12] dark:text-[#F5D77F]" />
            <h3 className="text-sm font-semibold font-display">Identidad Comercial del Negocio</h3>
          </div>
          <BrandLogo
            logoMediaId={logoMediaId}
            businessName={businessName || state.config.businessName}
            subtitle="Vista previa"
            size="sm"
          />
        </div>

        <ImagePickerField
          label="Logo del negocio"
          kind="logo"
          mediaId={logoMediaId}
          onChange={(next) => setLogoMediaId(next.mediaId)}
          compact
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="cfg-business-name" className="block text-xs font-medium mb-1">
              Nombre comercial *
            </label>
            <input
              id="cfg-business-name"
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="cfg-legal-name" className="block text-xs font-medium mb-1">
              Razón social / Propietario
            </label>
            <input
              id="cfg-legal-name"
              type="text"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="cfg-ruc" className="block text-xs font-medium mb-1">
              RUC / Cédula
            </label>
            <input
              id="cfg-ruc"
              type="text"
              value={ruc}
              onChange={(e) => setRuc(e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="cfg-phone" className="block text-xs font-medium mb-1">
              Teléfono / WhatsApp
            </label>
            <input
              id="cfg-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="cfg-main-address" className="block text-xs font-medium mb-1">
              Dirección principal
            </label>
            <input
              id="cfg-main-address"
              type="text"
              value={mainAddress}
              onChange={(e) => setMainAddress(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="cfg-branch-address" className="block text-xs font-medium mb-1">
              Sucursal / Punto de emisión
            </label>
            <input
              id="cfg-branch-address"
              type="text"
              value={branchAddress}
              onChange={(e) => setBranchAddress(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cfg-receipt-footer" className="block text-xs font-medium mb-1">
              Pie de ticket / Comprobante
            </label>
            <input
              id="cfg-receipt-footer"
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cfg-support" className="block text-xs font-medium mb-1">
              Contacto de soporte interno
            </label>
            <input
              id="cfg-support"
              type="text"
              value={supportContact}
              onChange={(e) => setSupportContact(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
            Guardar Identidad
          </button>
          {identitySaved && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Guardado</span>
            </span>
          )}
        </div>
      </form>

      {/* 2. Business Bank Accounts */}
      <div className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5DFD2] dark:border-[#D4AF37]/15">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#9A6B12] dark:text-[#F5D77F]" />
            <div>
              <h3 className="text-sm font-semibold font-display">Cuentas Bancarias y DeUna</h3>
              <p className="text-[11px] text-[#71717A] dark:text-[#A8A398]">
                Opciones visibles al cobrar transferencias, fiados y gastos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openNewBankModal}
            className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Agregar Cuenta</span>
          </button>
        </div>

        {bankAccounts.length === 0 ? (
          <div className="p-4 rounded-lg border border-dashed border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs text-[#71717A] dark:text-[#A8A398]">
            Sin cuentas propias todavía. El sistema usa bancos estándar (Pichincha, Guayaquil, Produbanco, DeUna).
          </div>
        ) : (
          <div className="divide-y divide-[#E5DFD2] dark:divide-[#D4AF37]/10 border border-[#E5DFD2] dark:border-[#D4AF37]/15 rounded-lg">
            {bankAccounts.map((acc) => (
              <div
                key={acc.id}
                className={`px-3.5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  !acc.active ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {acc.bankName} · {acc.accountType} · <span className="font-mono">{acc.accountNumber}</span>
                  </p>
                  <p className="text-[11px] text-[#71717A] dark:text-[#A8A398]">
                    Titular: {acc.holderName} · {acc.active ? 'Activa' : 'Inactiva'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleBankActive(acc)}
                    className="btn-tactile px-2.5 py-1 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-[11px] font-medium"
                  >
                    {acc.active ? 'Desactivar' : 'Activar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditBankModal(acc)}
                    aria-label={`Editar cuenta ${acc.bankName}`}
                    className="btn-tactile p-1.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBankAccount(acc)}
                    aria-label={`Eliminar cuenta ${acc.bankName}`}
                    className="btn-tactile p-1.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-red-600 dark:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. PIN Security & Costing */}
      <form onSubmit={handleSavePrefs} className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#9A6B12] dark:text-[#F5D77F]" />
          <h3 className="text-sm font-semibold font-display">PIN de Acceso, Guía Rápida y Costeo</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="pin-code-input" className="block text-xs font-medium">
              Cambiar PIN numérico (4 dígitos)
            </label>
            <input
              id="pin-code-input"
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="•••• (deja vacío para mantener el actual)"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="costing-method" className="block text-xs font-medium">
              Recálculo de costo al comprar
            </label>
            <select
              id="costing-method"
              value={costMethod}
              onChange={(e) => setCostMethod(e.target.value as CostingMethod)}
              className={inputClass}
            >
              <option value="weighted_avg">Promedio ponderado (Recomendado)</option>
              <option value="last_cost">Último costo de compra</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={quickPinRolesEnabled}
            onChange={(e) => setQuickPinRolesEnabled(e.target.checked)}
            className="w-4 h-4 accent-[#D4AF37]"
          />
          <span>Permitir PIN propio a Cajeros y Meseros registrados en Empleados</span>
        </label>

        {pinError && <p className="text-xs text-red-600 dark:text-red-400">{pinError}</p>}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
            Guardar PIN y Preferencias
          </button>
          <button
            type="button"
            onClick={handleReactivateGuide}
            className="btn-tactile inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/25 text-xs font-medium hover:border-[#D4AF37]/60"
          >
            <Compass className="w-3.5 h-3.5 text-[#9A6B12] dark:text-[#F5D77F]" />
            <span>Reactivar guía rápida (3 días)</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="btn-tactile inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar Respaldo JSON</span>
          </button>
          {savedMsg && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{savedMsg}</span>
            </span>
          )}
        </div>
      </form>

      {/* 4. Cloud Sync */}
      <div className="surface-card rounded-xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#8C6218] dark:text-[#EBD49A]" />
            <h3 className="text-sm font-semibold font-display">Sincronización en la Nube</h3>
          </div>
          <span className="text-[11px] font-mono text-[#71717A] dark:text-[#A1A1AA]">
            {projectInfo.projectId}
          </span>
        </div>

        <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
          Tus datos se guardan localmente y se sincronizan en tiempo real cuando hay conexión.
        </p>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="px-3 py-2 rounded-lg bg-[#F6F5F2] dark:bg-[#0D0E10] border border-[#E6E2DA] dark:border-white/8">
            <span className="text-[#71717A] dark:text-[#A1A1AA]">Estado: </span>
            <strong className="font-medium">
              {saveStatus === 'publicado_nube'
                ? 'Sincronizado'
                : saveStatus === 'guardando'
                  ? 'Sincronizando'
                  : 'Local'}
            </strong>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[#F6F5F2] dark:bg-[#0D0E10] border border-[#E6E2DA] dark:border-white/8">
            <span className="text-[#71717A] dark:text-[#A1A1AA]">Última sincronización: </span>
            <strong className="font-mono font-medium">
              {lastSyncAt ? formatDateTime(lastSyncAt) : '—'}
            </strong>
          </div>
          <button
            type="button"
            onClick={() => void onSyncNow()}
            className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sincronizar ahora</span>
          </button>
        </div>
      </div>

      {/* 5. PWA */}
      <div className="surface-card rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-[#9A6B12] dark:text-[#F5D77F]" />
          <h3 className="text-sm font-semibold font-display">Aplicación Instalable (PWA)</h3>
        </div>
        <p className="text-xs text-[#52525B] dark:text-[#A8A398]">
          Instala {state.config.businessName} en tu celular, tablet o computadora para abrirlo a pantalla completa.
        </p>
        {isInstalled ? (
          <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4" /> Aplicación instalada
          </span>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={handleInstallPwa}
            className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            <span>Instalar app</span>
          </button>
        ) : isIOS ? (
          <p className="text-xs text-[#52525B] dark:text-[#A8A398]">
            En iPhone/iPad (Safari): toca Compartir → &ldquo;Agregar a pantalla de inicio&rdquo;.
          </p>
        ) : (
          <p className="text-[11px] text-[#71717A] dark:text-[#A8A398]">
            Usa el ícono de instalación en la barra de direcciones de Chrome o Edge.
          </p>
        )}
      </div>

      {/* 6. Reset Business */}
      <div className="surface-card rounded-xl p-5 space-y-3 border-red-200 dark:border-red-900/40">
        <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
          <DatabaseBackup className="w-4 h-4" />
          <h3 className="text-sm font-semibold font-display">Restablecer negocio en cero</h3>
        </div>
        <p className="text-xs text-[#71717A] dark:text-[#A8A398]">
          Limpia productos, combos, mesas, ventas, caja y clientes para comenzar desde cero. Descarga un respaldo JSON primero si deseas conservar tu historial.
        </p>

        {resetStep === 0 && (
          <button
            type="button"
            onClick={() => setResetStep(1)}
            className="btn-tactile inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Restablecer negocio en cero</span>
          </button>
        )}

        {resetStep === 1 && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2">
            <p className="text-xs font-medium text-red-800 dark:text-red-300 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Confirmación 1 de 2: Se borrarán todos los registros actuales.</span>
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setResetStep(2)}
                className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-medium"
              >
                Continuar
              </button>
              <button
                type="button"
                onClick={() => setResetStep(0)}
                className="px-3 py-1.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {resetStep === 2 && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 space-y-2">
            <p className="text-xs font-semibold text-red-800 dark:text-red-300">
              Confirmación final (2 de 2): ¿Seguro que deseas dejar todo en cero?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateState(() => createBlankState());
                  setResetStep(0);
                  showToast('Negocio restablecido en cero', 'warning');
                }}
                className="px-4 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-medium"
              >
                Sí, borrar todo
              </button>
              <button
                type="button"
                onClick={() => setResetStep(0)}
                className="px-3 py-1.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bank Account Modal */}
      {bankFormOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setBankFormOpen(false)}
        >
          <form
            onSubmit={handleSaveBankAccount}
            onClick={(e) => e.stopPropagation()}
            className="surface-card rounded-xl max-w-md w-full p-5 space-y-4 border border-[#D4AF37]/30"
          >
            <div className="flex items-center justify-between border-b border-[#E5DFD2] dark:border-[#D4AF37]/15 pb-3">
              <h3 className="text-base font-semibold font-display">
                {editingBankId ? 'Editar Cuenta' : 'Nueva Cuenta Bancaria'}
              </h3>
              <button type="button" onClick={() => setBankFormOpen(false)} aria-label="Cerrar">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Banco o Billetera *</label>
                <input
                  type="text"
                  required
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                  placeholder="Ej. Banco Pichincha, DeUna"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tipo</label>
                <select value={bType} onChange={(e) => setBType(e.target.value)} className={inputClass}>
                  <option value="Ahorros">Ahorros</option>
                  <option value="Corriente">Corriente</option>
                  <option value="DeUna">DeUna / Celular</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Número *</label>
                <input
                  type="text"
                  required
                  value={bNumber}
                  onChange={(e) => setBNumber(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Titular</label>
                <input type="text" value={bHolder} onChange={(e) => setBHolder(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">CI / RUC</label>
                <input
                  type="text"
                  value={bHolderId}
                  onChange={(e) => setBHolderId(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={bActive}
                  onChange={(e) => setBActive(e.target.checked)}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
                <span>Cuenta activa</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBankFormOpen(false)}
                className="btn-tactile px-4 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs"
              >
                Cancelar
              </button>
              <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
