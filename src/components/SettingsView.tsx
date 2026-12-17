import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Cloud,
  DatabaseBackup,
  Download,
  Edit3,
  KeyRound,
  Landmark,
  LogOut,
  Plus,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { createBlankState } from '../data/seedData';
import {
  getActiveFirebaseProjectInfo,
  isUsingCustomFirebase,
  type FirebaseDiagnosticError,
} from '../services/firebaseClient';
import {
  downloadTextFile,
  loadCustomFirebaseConfig,
  saveCustomFirebaseConfig,
  type CustomFirebaseCredentials,
} from '../services/storage';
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
  user: User | null;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  syncStatus: string;
  saveStatus: SaveStatus;
  lastSyncAt: string | null;
  syncDiagnostic: FirebaseDiagnosticError | null;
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
  lastSyncAt,
  syncDiagnostic,
  onRefreshFirebaseConfig,
}: SettingsViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  // Business Identity form state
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

  // Bank Accounts CRUD state
  const [bankFormOpen, setBankFormOpen] = useState(false);
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [bName, setBName] = useState('');
  const [bType, setBType] = useState('Ahorros');
  const [bNumber, setBNumber] = useState('');
  const [bHolder, setBHolder] = useState('');
  const [bHolderId, setBHolderId] = useState('');
  const [bActive, setBActive] = useState(true);

  // Security & Costing state
  const [pinEnabled, setPinEnabled] = useState(state.config.pinEnabled);
  const [quickPinRolesEnabled, setQuickPinRolesEnabled] = useState(
    Boolean(state.config.quickPinRolesEnabled),
  );
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [costMethod, setCostMethod] = useState<CostingMethod>(state.config.costingMethod);
  const [savedMsg, setSavedMsg] = useState('');

  // Reset confirmation
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);

  // Optional secondary custom Firebase JSON override
  const [showFirebaseConfig, setShowFirebaseConfig] = useState(false);
  const [firebaseJson, setFirebaseJson] = useState(() => {
    const existing = loadCustomFirebaseConfig();
    return existing ? JSON.stringify(existing, null, 2) : '';
  });
  const [firebaseMsg, setFirebaseMsg] = useState('');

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
        updatedAt: new Date().toISOString(),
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
            updatedAt: new Date().toISOString(),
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

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          config: {
            ...prev.config,
            pinEnabled,
            pinHash: nextPinHash,
            quickPinRolesEnabled,
            costingMethod: costMethod,
            updatedAt: new Date().toISOString(),
          },
        },
        {
          action: 'editar',
          entity: 'Seguridad y Costeo',
          detail: `PIN ${pinEnabled ? 'activo' : 'desactivado'} · Roles PIN ${
            quickPinRolesEnabled ? 'activos' : 'inactivos'
          } · Costeo ${costMethod}`,
        },
      ),
    );
    setPinInput('');
    setSavedMsg('Preferencias guardadas correctamente.');
    showToast('Preferencias de seguridad y costeo guardadas');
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
      setFirebaseMsg('Proyecto alternativo guardado. Ahora puedes iniciar sesión con Google.');
      showToast('Proyecto Firebase alternativo aplicado');
    } catch {
      setFirebaseMsg('JSON inválido. Revisa la sintaxis antes de guardar.');
    }
  };

  const handleClearFirebaseJson = () => {
    saveCustomFirebaseConfig(null);
    setFirebaseJson('');
    onRefreshFirebaseConfig();
    setFirebaseMsg('Se restauró el proyecto principal barcito-diana.');
    showToast('Restaurado a proyecto barcito-diana');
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

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
          Configuración de {state.config.businessName}
        </h2>
        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
          Identidad comercial, cuentas bancarias, seguridad con PIN, instalación PWA y sincronización Firebase
        </p>
      </div>

      {/* 1. Business Identity */}
      <form
        onSubmit={handleSaveIdentity}
        className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E7E5E4] dark:border-[#27272A]">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
            <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
              Identidad Comercial del Negocio
            </h3>
          </div>
          <BrandLogo
            logoMediaId={logoMediaId}
            businessName={businessName || state.config.businessName}
            subtitle="Vista previa en tickets y barra"
            size="sm"
          />
        </div>

        <ImagePickerField
          label="Logo del negocio (aparece en la barra lateral, login y tickets)"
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
              placeholder="Ej. Barcito de Diana"
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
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
              placeholder="Ej. Diana Carolina..."
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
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
              placeholder="Ej. 0999999999001"
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
            />
          </div>
          <div>
            <label htmlFor="cfg-phone" className="block text-xs font-medium mb-1">
              Teléfono / WhatsApp del local
            </label>
            <input
              id="cfg-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej. 0991234567"
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
            />
          </div>
          <div>
            <label htmlFor="cfg-main-address" className="block text-xs font-medium mb-1">
              Dirección principal / Matriz
            </label>
            <input
              id="cfg-main-address"
              type="text"
              value={mainAddress}
              onChange={(e) => setMainAddress(e.target.value)}
              placeholder="Av. Principal y Calle..."
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
            />
          </div>
          <div>
            <label htmlFor="cfg-branch-address" className="block text-xs font-medium mb-1">
              Dirección sucursal / Punto de emisión
            </label>
            <input
              id="cfg-branch-address"
              type="text"
              value={branchAddress}
              onChange={(e) => setBranchAddress(e.target.value)}
              placeholder="Opcional"
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cfg-receipt-footer" className="block text-xs font-medium mb-1">
              Pie de ticket / Mensaje de comprobante
            </label>
            <input
              id="cfg-receipt-footer"
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              placeholder="Ej. Gracias por preferir Barcito de Diana · Bebida con moderación"
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cfg-support" className="block text-xs font-medium mb-1">
              Contacto de soporte o administrador interno (opcional)
            </label>
            <input
              id="cfg-support"
              type="text"
              value={supportContact}
              onChange={(e) => setSupportContact(e.target.value)}
              placeholder="Ej. WhatsApp soporte: 099..."
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] dark:bg-[#B45309] dark:hover:bg-[#9A3412] text-white text-xs font-medium transition-colors"
          >
            Guardar Identidad del Negocio
          </button>
          {identitySaved && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Cambios guardados</span>
            </span>
          )}
        </div>
      </form>

      {/* 2. Business Bank Accounts */}
      <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7E5E4] dark:border-[#27272A]">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
            <div>
              <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                Cuentas Bancarias para Transferencias
              </h3>
              <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                Aparecerán como opciones en POS, cobro de fiados, compras, gastos y pagos a proveedores
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openNewBankModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Agregar Cuenta</span>
          </button>
        </div>

        {bankAccounts.length === 0 ? (
          <div className="p-4 rounded-md border border-dashed border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs text-[#71717A] dark:text-[#A1A1AA]">
            No has configurado cuentas propias todavía. Mientras tanto el sistema ofrece los bancos estándar del país (Pichincha, Guayaquil, Produbanco, DeUna, etc.). Agrega tus cuentas reales aquí para facilitar la conciliación.
          </div>
        ) : (
          <div className="divide-y divide-[#E7E5E4] dark:divide-[#27272A] border border-[#E7E5E4] dark:border-[#27272A] rounded-md">
            {bankAccounts.map((acc) => (
              <div
                key={acc.id}
                className={`px-3.5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  !acc.active ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#18181B] dark:text-[#FAFAFA]">
                    {acc.bankName} · {acc.accountType} ·{' '}
                    <span className="font-mono">{acc.accountNumber}</span>
                  </p>
                  <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                    Titular: {acc.holderName}
                    {acc.holderId ? ` · CI/RUC ${acc.holderId}` : ''} ·{' '}
                    {acc.active ? 'Activa' : 'Inactiva'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleBankActive(acc)}
                    className="px-2.5 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[11px] font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                  >
                    {acc.active ? 'Desactivar' : 'Activar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditBankModal(acc)}
                    aria-label={`Editar cuenta ${acc.bankName}`}
                    className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBankAccount(acc)}
                    aria-label={`Eliminar cuenta ${acc.bankName}`}
                    className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Turnkey Installable PWA */}
      <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
          <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
            Aplicación Instalable (PWA)
          </h3>
        </div>
        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] leading-relaxed">
          Instala {state.config.businessName} en tu computadora, tablet o celular para abrirlo en pantalla completa sin barras del navegador y seguir operando incluso si la conexión falla momentáneamente.
        </p>

        {isInstalled ? (
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4" />
            <span>Aplicación instalada en este dispositivo</span>
          </div>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={handleInstallPwa}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
          >
            <Download className="w-4 h-4" />
            <span>Instalar app en este dispositivo</span>
          </button>
        ) : isIOS ? (
          <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-xs text-[#52525B] dark:text-[#A1A1AA] space-y-1">
            <p className="font-medium text-[#18181B] dark:text-[#FAFAFA]">
              Instalación manual en iPhone / iPad (Safari):
            </p>
            <p>1. Toca el botón Compartir en la barra inferior de Safari.</p>
            <p>2. Selecciona &ldquo;Agregar a pantalla de inicio&rdquo; y confirma el nombre.</p>
          </div>
        ) : (
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            Si tu navegador admite instalación, verás el ícono de instalar en la barra de direcciones (Chrome/Edge) o en el menú del navegador.
          </p>
        )}

        {state.config.supportContact && (
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] pt-1 border-t border-[#E7E5E4] dark:border-[#27272A]">
            Soporte técnico: <strong className="text-[#18181B] dark:text-[#FAFAFA]">{state.config.supportContact}</strong>
          </p>
        )}
      </div>

      {/* 4. Firebase Multi-device Sync */}
      <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
            <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
              Sincronización Multidispositivo (Firebase)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-[#52525B] dark:text-[#A1A1AA]">
            Proyecto: {projectInfo.projectId}
            {isUsingCustomFirebase() ? ' · Alternativo' : ' · Fijo por defecto'}
          </span>
        </div>

        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] leading-relaxed">
          Todos los cambios se guardan localmente de forma automática. Al conectar tu cuenta de Google, ventas, inventario, mesas, nómina y caja se sincronizan en tiempo real entre dispositivos usando{' '}
          <strong className="text-[#18181B] dark:text-[#FAFAFA]">{projectInfo.projectId}</strong>.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
            <p className="text-[11px] text-[#71717A]">Proyecto activo</p>
            <p className="font-mono font-medium truncate">{projectInfo.projectId}</p>
          </div>
          <div className="p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
            <p className="text-[11px] text-[#71717A]">Dominio Auth</p>
            <p className="font-mono truncate">{projectInfo.authDomain}</p>
          </div>
          <div className="p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
            <p className="text-[11px] text-[#71717A]">Última sincronización</p>
            <p className="font-mono truncate">
              {lastSyncAt
                ? formatDateTime(lastSyncAt)
                : saveStatus === 'error_conexion'
                  ? 'Error de conexión'
                  : user
                    ? 'Conectado'
                    : 'Solo local'}
            </p>
          </div>
        </div>

        {user ? (
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3 py-1.5 rounded-md">
              Conectado: <strong>{user.email || user.uid}</strong>
            </span>
            <button
              type="button"
              onClick={onSyncNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sincronizar ahora</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onSignInGoogle}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
            >
              <Cloud className="w-4 h-4" />
              <span>Conectar con Google (Sincronizar)</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFirebaseConfig((v) => !v)}
              className="px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              {showFirebaseConfig ? 'Ocultar configuración avanzada' : 'Configuración avanzada (JSON)'}
            </button>
          </div>
        )}

        {syncStatus && (
          <p className="text-xs text-[#9A3412] dark:text-[#D97706] bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] rounded-md px-3 py-2">
            {syncStatus}
          </p>
        )}

        {syncDiagnostic && (
          <div
            role="alert"
            className="p-3.5 rounded-md bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-1.5 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-red-800 dark:text-red-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Diagnóstico de conexión Firebase</span>
            </div>
            <p className="font-mono text-red-700 dark:text-red-300">
              <strong>error.code:</strong> {syncDiagnostic.code}
            </p>
            <p className="text-red-700 dark:text-red-300 break-words">
              <strong>error.message:</strong> {syncDiagnostic.message}
            </p>
            <div className="pt-1 text-[11px] font-mono text-red-700 dark:text-red-400 flex flex-wrap gap-x-4 gap-y-1">
              <span>hostname: {syncDiagnostic.hostname || '(desconocido)'}</span>
              <span>authDomain: {syncDiagnostic.authDomain}</span>
              <span>projectId: {syncDiagnostic.projectId}</span>
            </div>
            {syncDiagnostic.code.includes('unauthorized-domain') && (
              <p className="text-[11px] text-red-800 dark:text-red-200 pt-1">
                Agrega el dominio <strong className="font-mono">{syncDiagnostic.hostname}</strong> en Firebase Console → Authentication → Settings → Authorized domains.
              </p>
            )}
          </div>
        )}

        {user && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowFirebaseConfig((v) => !v)}
              className="text-[11px] font-medium text-[#71717A] hover:text-[#18181B] dark:hover:text-[#FAFAFA] underline"
            >
              {showFirebaseConfig
                ? 'Ocultar configuración avanzada (Proyecto alternativo)'
                : 'Configuración avanzada (Proyecto Firebase alternativo en JSON)'}
            </button>
          </div>
        )}

        {showFirebaseConfig && (
          <form
            onSubmit={handleSaveFirebaseJson}
            className="p-4 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-3"
          >
            <label htmlFor="custom-firebase-json" className="block text-xs font-medium">
              Respaldo opcional: pega un JSON alternativo de Firebase (por defecto siempre se usa barcito-diana)
            </label>
            <textarea
              id="custom-firebase-json"
              rows={5}
              value={firebaseJson}
              onChange={(e) => setFirebaseJson(e.target.value)}
              placeholder={'{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "...",\n  "appId": "..."\n}'}
              className="w-full p-3 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="px-3.5 py-2 rounded-md bg-[#9A3412] text-white text-xs font-medium"
              >
                Usar proyecto alternativo
              </button>
              {isUsingCustomFirebase() && (
                <button
                  type="button"
                  onClick={handleClearFirebaseJson}
                  className="px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
                >
                  Volver a barcito-diana (por defecto)
                </button>
              )}
            </div>
            {firebaseMsg && (
              <p className="text-xs text-[#9A3412] dark:text-[#D97706]">{firebaseMsg}</p>
            )}
          </form>
        )}
      </div>

      {/* 5. Security, Staff Roles & Costing */}
      <form
        onSubmit={handleSavePrefs}
        className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
          <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
            Seguridad con PIN, Roles Rápidos y Costeo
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
              className="w-full sm:w-80 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
            >
              <option value="weighted_avg">Promedio ponderado (Recomendado)</option>
              <option value="last_cost">Último costo de compra</option>
            </select>
          </div>

          <div className="pt-2 border-t border-[#E7E5E4] dark:border-[#27272A] space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={pinEnabled}
                onChange={(e) => {
                  setPinEnabled(e.target.checked);
                  setPinError('');
                }}
                className="w-4 h-4 accent-[#9A3412]"
              />
              <span>Activar bloqueo de pantalla con PIN de administrador (4 dígitos, SHA-256)</span>
            </label>

            {pinEnabled && (
              <div className="max-w-xs space-y-1 pl-6">
                <label htmlFor="pin-code-input" className="block text-[11px] text-[#71717A]">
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
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={quickPinRolesEnabled}
                onChange={(e) => setQuickPinRolesEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#9A3412]"
              />
              <span>
                Activar cambio rápido de operador por PIN (permite asignar PIN propio a Cajeros y Meseros en Empleados)
              </span>
            </label>

            {pinError && <p className="text-xs text-red-700 dark:text-red-400">{pinError}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
          >
            Guardar Preferencias
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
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

      {/* 6. Double Confirmation Reset Business to Zero */}
      <div className="bg-white dark:bg-[#141416] border border-red-200 dark:border-red-900/50 rounded-lg p-5 space-y-3">
        <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
          <DatabaseBackup className="w-4 h-4" />
          <h3 className="text-sm font-semibold font-display">Restablecer negocio en cero</h3>
        </div>
        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
          Esta acción limpia por completo productos, combos, mesas, ventas, caja, empleados, clientes, proveedores, envases y configuración tributaria para comenzar desde cero. Descarga un respaldo JSON antes si deseas conservar tu historial.
        </p>

        {resetStep === 0 && (
          <button
            type="button"
            onClick={() => setResetStep(1)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Restablecer negocio en cero</span>
          </button>
        )}

        {resetStep === 1 && (
          <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2.5">
            <p className="text-xs font-medium text-red-800 dark:text-red-300 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Confirmación 1 de 2: Se borrarán todos los registros actuales del negocio.</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setResetStep(2)}
                className="px-3.5 py-2 rounded-md bg-red-700 text-white text-xs font-medium"
              >
                Continuar con el reinicio
              </button>
              <button
                type="button"
                onClick={() => setResetStep(0)}
                className="px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {resetStep === 2 && (
          <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 space-y-2.5">
            <p className="text-xs font-semibold text-red-800 dark:text-red-300">
              Confirmación final (2 de 2): ¿Seguro que deseas dejar {state.config.businessName} 100% en cero?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateState(() => createBlankState());
                  setResetStep(0);
                  showToast('Negocio restablecido en cero', 'warning');
                }}
                className="px-4 py-2 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-medium"
              >
                Sí, borrar todo y dejar en cero
              </button>
              <button
                type="button"
                onClick={() => setResetStep(0)}
                className="px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bank Account Add/Edit Modal */}
      {bankFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBankAccount}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <h3 className="text-base font-semibold font-display">
                {editingBankId ? 'Editar Cuenta Bancaria' : 'Nueva Cuenta Bancaria'}
              </h3>
              <button
                type="button"
                onClick={() => setBankFormOpen(false)}
                aria-label="Cerrar"
                className="p-1 rounded-md hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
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
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tipo de cuenta</label>
                <select
                  value={bType}
                  onChange={(e) => setBType(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                >
                  <option value="Ahorros">Ahorros</option>
                  <option value="Corriente">Corriente</option>
                  <option value="DeUna">DeUna / Celular</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">N° de cuenta / Celular *</label>
                <input
                  type="text"
                  required
                  value={bNumber}
                  onChange={(e) => setBNumber(e.target.value)}
                  placeholder="Ej. 2201456789"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Titular</label>
                <input
                  type="text"
                  value={bHolder}
                  onChange={(e) => setBHolder(e.target.value)}
                  placeholder="Nombre del titular"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Cédula / RUC titular</label>
                <input
                  type="text"
                  value={bHolderId}
                  onChange={(e) => setBHolderId(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={bActive}
                  onChange={(e) => setBActive(e.target.checked)}
                  className="w-4 h-4 accent-[#9A3412]"
                />
                <span>Cuenta activa para cobros y transferencias</span>
              </label>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBankFormOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                Guardar Cuenta
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
