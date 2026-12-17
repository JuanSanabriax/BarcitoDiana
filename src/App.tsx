import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Beer, RefreshCw, Search, WifiOff, X } from 'lucide-react';
import { BillingSriView } from './components/BillingSriView';
import { CashRegisterView } from './components/CashRegisterView';
import { CombosView } from './components/CombosView';
import { ContainersView } from './components/ContainersView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryView } from './components/InventoryView';
import { MediaLightboxModal, type LightboxPayload } from './components/MediaLightboxModal';
import { PinLockModal, type UnlockedStaffSession } from './components/PinLockModal';
import { PosView } from './components/PosView';
import { PurchasesExpensesView } from './components/PurchasesExpensesView';
import { ReceiptModal } from './components/ReceiptModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { NAV_ITEMS, SaveStatusBadge, SidebarNav } from './components/SidebarNav';
import { SuppliersView } from './components/SuppliersView';
import { UiFeedbackProvider, useUiFeedback } from './components/ToastContext';
import { TransferReceiptsView } from './components/TransferReceiptsView';
import {
  checkRedirectSignIn,
  formatFirebaseErrorDiagnostic,
  loadStoreSnapshotFromServer,
  refreshFirebaseRuntime,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  subscribeStoreRealtime,
  syncStateToFirestore,
  testConnection,
  type FirebaseDiagnosticError,
} from './services/firebaseClient';
import { loadLocalState, saveLocalState } from './services/storage';
import type { AppState, ModuleId, Sale, SaveStatus } from './types/domain';
import {
  computeDashboardMetrics,
  formatUSD,
  getAllowedModulesForRole,
} from './utils/accounting';
import { useOnlineStatus, useServiceWorkerUpdate } from './utils/pwa';

interface GlobalSearchResult {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  module: ModuleId;
}

function BarcitoApp() {
  const { showToast } = useUiFeedback();
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [activeStaffSession, setActiveStaffSession] = useState<UnlockedStaffSession>({
    name: 'Propietario',
    role: 'Administrador',
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const initial = loadLocalState();
    const skipPin =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    if (skipPin) return false;
    const ownerPin = Boolean(initial.config.pinEnabled && initial.config.pinHash);
    const staffPin = Boolean(
      initial.config.quickPinRolesEnabled &&
        (initial.employees || []).some((e) => e.status === 'activo' && Boolean(e.quickPinHash)),
    );
    return ownerPin || staffPin;
  });
  const [receiptModal, setReceiptModal] = useState<{
    sale: Sale;
    initialTab: 'ticket' | 'ride' | 'xml';
  } | null>(null);
  const [lightboxPayload, setLightboxPayload] = useState<LightboxPayload | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('guardado_local');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncDiagnostic, setSyncDiagnostic] = useState<FirebaseDiagnosticError | null>(null);
  const [firebaseEpoch, setFirebaseEpoch] = useState(0);

  const { hasUpdate, applyUpdate } = useServiceWorkerUpdate();
  const isOnline = useOnlineStatus();

  const applyingRemoteRef = useRef(false);
  const localDirtyRef = useRef(false);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const hydratingRef = useRef(false);
  const manualSignInInProgressRef = useRef(false);
  const activeUidRef = useRef<string | null>(null);
  const lastSerializedRef = useRef<string>('');
  const syncTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const hasOwnerPin = Boolean(state.config.pinEnabled && state.config.pinHash);
  const hasStaffPin = Boolean(
    state.config.quickPinRolesEnabled &&
      (state.employees || []).some((e) => e.status === 'activo' && Boolean(e.quickPinHash)),
  );
  const hasAnyPin = hasOwnerPin || hasStaffPin;

  const allowedModules = useMemo(
    () => getAllowedModulesForRole(activeStaffSession.role),
    [activeStaffSession.role],
  );

  // Enforce role-based module restriction when staff session or state updates
  useEffect(() => {
    if (!allowedModules.includes(activeModule)) {
      setActiveModule(allowedModules[0] || 'dashboard');
    }
  }, [allowedModules, activeModule]);

  const handleSelectModule = useCallback(
    (nextModule: ModuleId) => {
      if (allowedModules.includes(nextModule)) {
        setActiveModule(nextModule);
      }
    },
    [allowedModules],
  );

  // Always download real cloud state BEFORE allowing this device to write to Firestore
  const hydrateFromCloud = useCallback(async (uid: string, isManualSignIn = false) => {
    if (hydratingRef.current && !isManualSignIn) return;
    hydratingRef.current = true;
    setSaveStatus('guardando');
    try {
      const result = await loadStoreSnapshotFromServer(uid);
      if (activeUidRef.current !== uid) return;

      if (result.status === 'found') {
        const remoteStr = JSON.stringify(result.state);
        if (!localDirtyRef.current) {
          applyingRemoteRef.current = true;
          lastSerializedRef.current = remoteStr;
          saveLocalState(result.state);
          stateRef.current = result.state;
          setState(result.state);
        }
        cloudHydratedUidRef.current = uid;
        setLastSyncAt(new Date().toISOString());
        setSyncDiagnostic(null);
        setSaveStatus(localDirtyRef.current ? 'guardando' : 'publicado_nube');
        setSyncStatus('Cuenta conectada y sincronizada en tiempo real con Firebase (barcito-diana).');
      } else if (result.status === 'missing') {
        cloudHydratedUidRef.current = uid;
        if (isManualSignIn) {
          const currentLocal = stateRef.current;
          const localStr = JSON.stringify(currentLocal);
          await syncStateToFirestore(currentLocal);
          lastSerializedRef.current = localStr;
          if (JSON.stringify(stateRef.current) === localStr) {
            localDirtyRef.current = false;
          }
          setLastSyncAt(new Date().toISOString());
          setSyncDiagnostic(null);
          setSaveStatus('publicado_nube');
          setSyncStatus('Primer respaldo creado en Firebase (barcito-diana).');
        } else {
          setSyncDiagnostic(null);
          setSaveStatus('guardado_local');
          setSyncStatus(
            'Conectado a Firebase. Aún no hay respaldo en la nube; se creará al guardar tu primer cambio.',
          );
        }
      } else {
        cloudHydratedUidRef.current = null;
        setSaveStatus('error_conexion');
        setSyncStatus(
          'El respaldo en Firebase existe pero no se pudo leer completo. No se sobrescribió para proteger tus datos.',
        );
      }
    } catch (err) {
      cloudHydratedUidRef.current = null;
      const diag = formatFirebaseErrorDiagnostic(err);
      setSyncDiagnostic(diag);
      setSaveStatus('error_conexion');
      setSyncStatus(`[${diag.code}] ${diag.message}`);
    } finally {
      hydratingRef.current = false;
    }
  }, []);

  // Startup Firebase connectivity check, mobile redirect result handler & auth listener
  useEffect(() => {
    let active = true;
    testConnection();

    checkRedirectSignIn()
      .then(async (redirectUser) => {
        if (!active || !redirectUser) return;
        manualSignInInProgressRef.current = true;
        activeUidRef.current = redirectUser.uid;
        setUser(redirectUser);
        setSyncStatus('Completando sincronización después de iniciar sesión...');
        try {
          await hydrateFromCloud(redirectUser.uid, true);
        } finally {
          manualSignInInProgressRef.current = false;
        }
      })
      .catch((err) => {
        if (!active) return;
        const diag = formatFirebaseErrorDiagnostic(err);
        setSyncDiagnostic(diag);
        setSaveStatus('error_conexion');
        setSyncStatus(`[${diag.code}] ${diag.message}`);
      });

    const unsub = subscribeAuth((u) => {
      if (!active) return;
      activeUidRef.current = u?.uid || null;
      setUser(u);
      if (!u) {
        cloudHydratedUidRef.current = null;
        if (syncTimerRef.current) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        setSaveStatus('guardado_local');
        return;
      }
      if (cloudHydratedUidRef.current !== u.uid && !manualSignInInProgressRef.current) {
        void hydrateFromCloud(u.uid, false);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [firebaseEpoch, hydrateFromCloud]);

  // Retry cloud hydration automatically when internet returns if not hydrated yet
  useEffect(() => {
    if (!user || !isOnline) return;
    if (
      cloudHydratedUidRef.current !== user.uid &&
      !hydratingRef.current &&
      !manualSignInInProgressRef.current
    ) {
      void hydrateFromCloud(user.uid, false);
    }
  }, [user, isOnline, hydrateFromCloud]);

  // Real-time Firestore listener when user is authenticated
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeStoreRealtime(
      user.uid,
      (remoteState) => {
        if (localDirtyRef.current) return;
        if (cloudHydratedUidRef.current !== user.uid) return;
        const remoteStr = JSON.stringify(remoteState);
        if (remoteStr === lastSerializedRef.current) return;
        applyingRemoteRef.current = true;
        lastSerializedRef.current = remoteStr;
        saveLocalState(remoteState);
        stateRef.current = remoteState;
        setState(remoteState);
        setLastSyncAt(new Date().toISOString());
        setSyncDiagnostic(null);
        setSaveStatus('publicado_nube');
      },
      (err) => {
        const diag = formatFirebaseErrorDiagnostic(err);
        setSyncDiagnostic(diag);
        setSaveStatus('error_conexion');
        setSyncStatus(`[${diag.code}] ${diag.message}`);
      },
    );
    return unsub;
  }, [user, firebaseEpoch]);

  // Global keyboard shortcut: Ctrl+K / Cmd+K for Global Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen]);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.config.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.config.darkMode]);

  // Persist local changes immediately; push to Firestore ONLY after cloud hydration AND real local edits
  useEffect(() => {
    const serialized = JSON.stringify(state);
    if (applyingRemoteRef.current) {
      applyingRemoteRef.current = false;
      lastSerializedRef.current = serialized;
      return;
    }

    const ok = saveLocalState(state);
    if (!ok) {
      setSaveStatus('error_conexion');
      return;
    }

    if (!user) {
      setSaveStatus('guardado_local');
      return;
    }

    if (cloudHydratedUidRef.current !== user.uid || !localDirtyRef.current) {
      return;
    }

    if (!isOnline) {
      setSaveStatus('guardado_local');
      return;
    }

    lastSerializedRef.current = serialized;
    setSaveStatus('guardando');
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    const snapshotToSync = state;
    const serializedToSync = serialized;
    syncTimerRef.current = window.setTimeout(async () => {
      try {
        await syncStateToFirestore(snapshotToSync);
        if (JSON.stringify(stateRef.current) === serializedToSync) {
          localDirtyRef.current = false;
        }
        setLastSyncAt(new Date().toISOString());
        setSyncDiagnostic(null);
        setSaveStatus('publicado_nube');
      } catch (err) {
        const diag = formatFirebaseErrorDiagnostic(err);
        setSyncDiagnostic(diag);
        setSaveStatus('error_conexion');
        setSyncStatus(`[${diag.code}] ${diag.message}`);
      }
    }, 400);

    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [state, user, isOnline]);

  const handleUpdateState = useCallback((updater: (prev: AppState) => AppState) => {
    localDirtyRef.current = true;
    setState((prev) => {
      const next = updater(prev);
      return {
        ...next,
        config: {
          ...next.config,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, []);

  const handleToggleDark = () => {
    handleUpdateState((prev) => ({
      ...prev,
      config: { ...prev.config, darkMode: !prev.config.darkMode },
    }));
  };

  const handleSignInGoogle = async () => {
    try {
      manualSignInInProgressRef.current = true;
      setSyncDiagnostic(null);
      setSyncStatus('Conectando con Google...');
      setSaveStatus('guardando');
      const result = await signInWithGoogle();
      if (result === 'redirect') {
        setSyncStatus('Redirigiendo a Google para completar el inicio de sesión...');
        return;
      }
      activeUidRef.current = result.uid;
      setUser(result);
      await hydrateFromCloud(result.uid, true);
      showToast('Google conectado y sincronizado en la nube');
    } catch (err) {
      const diag = formatFirebaseErrorDiagnostic(err);
      setSyncDiagnostic(diag);
      setSaveStatus('error_conexion');
      setSyncStatus(`[${diag.code}] ${diag.message}`);
    } finally {
      manualSignInInProgressRef.current = false;
    }
  };

  const handleSignOut = async () => {
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    cloudHydratedUidRef.current = null;
    localDirtyRef.current = false;
    activeUidRef.current = null;
    await signOutUser();
    setUser(null);
    setSyncDiagnostic(null);
    setSaveStatus('guardado_local');
    setSyncStatus('Sesión cerrada. Tus datos siguen guardados localmente en este equipo.');
    showToast('Sesión cerrada', 'info');
  };

  const handleSyncNow = async () => {
    if (!user) {
      setSyncStatus('Primero conecta tu cuenta de Google para sincronizar con Firebase.');
      showToast('Primero inicia sesión con Google', 'info');
      return;
    }
    try {
      setSyncDiagnostic(null);
      setSaveStatus('guardando');
      setSyncStatus('Publicando en Firebase...');
      const current = stateRef.current;
      const serialized = JSON.stringify(current);
      await syncStateToFirestore(current);
      cloudHydratedUidRef.current = user.uid;
      lastSerializedRef.current = serialized;
      if (JSON.stringify(stateRef.current) === serialized) {
        localDirtyRef.current = false;
      }
      setLastSyncAt(new Date().toISOString());
      setSaveStatus('publicado_nube');
      setSyncStatus('Respaldo en la nube publicado correctamente.');
      showToast('Respaldo publicado en Firebase');
    } catch (err) {
      const diag = formatFirebaseErrorDiagnostic(err);
      setSyncDiagnostic(diag);
      setSaveStatus('error_conexion');
      setSyncStatus(`[${diag.code}] ${diag.message}`);
    }
  };

  const handleRefreshFirebaseConfig = () => {
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    cloudHydratedUidRef.current = null;
    localDirtyRef.current = false;
    activeUidRef.current = null;
    refreshFirebaseRuntime();
    setUser(null);
    setSyncDiagnostic(null);
    setFirebaseEpoch((n) => n + 1);
    setSaveStatus('guardado_local');
  };

  const metrics = computeDashboardMetrics(state);
  const cashOpen = state.cashSessions.some((s) => s.status === 'abierta');
  const alertCount =
    metrics.lowStockProducts.length +
    metrics.overdueCustomers.length +
    metrics.overduePurchasesCount +
    (metrics.pendingContainersCount > 0 ? 1 : 0);

  const openTablesCount =
    state.tables.filter((t) => t.items.length > 0).length + state.openTabs.length;

  const pendingTransfersCount = useMemo(() => {
    let count = 0;
    for (const s of state.sales) {
      if (s.status !== 'anulada' && s.transferPaid > 0 && (s.transferStatus || 'pendiente') === 'pendiente') {
        count += 1;
      }
    }
    for (const e of state.expenses) {
      if (e.method === 'transferencia' && e.transferStatus === 'pendiente') count += 1;
    }
    for (const p of state.purchases) {
      if (p.paymentMethod === 'transferencia' && p.paidAmount > 0 && p.transferStatus === 'pendiente') {
        count += 1;
      }
    }
    for (const pay of state.payrollPayments || []) {
      if (pay.method === 'transferencia' && pay.amount > 0 && pay.transferStatus === 'pendiente') {
        count += 1;
      }
    }
    return count;
  }, [state.sales, state.expenses, state.purchases, state.payrollPayments]);

  const globalSearchResults = useMemo<GlobalSearchResult[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: GlobalSearchResult[] = [];
    const allowedSet = new Set(allowedModules);

    for (const p of state.products) {
      if (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      ) {
        results.push({
          id: `sr_prod_${p.id}`,
          title: p.name,
          subtitle: `Stock: ${p.stockUnits} u. · Local ${formatUSD(p.priceLocal)} · Llevar ${formatUSD(p.priceTakeaway)}`,
          badge: 'Producto',
          module: 'inventory',
        });
      }
    }

    for (const c of state.combos) {
      if (c.name.toLowerCase().includes(q)) {
        results.push({
          id: `sr_combo_${c.id}`,
          title: c.name,
          subtitle: `Local ${formatUSD(c.priceLocal)} · Llevar ${formatUSD(c.priceTakeaway)}`,
          badge: 'Combo',
          module: 'combos',
        });
      }
    }

    for (const t of state.tables) {
      if (t.name.toLowerCase().includes(q)) {
        results.push({
          id: `sr_table_${t.id}`,
          title: t.name,
          subtitle: `${t.items.length} ítem(s) en cuenta · Estado: ${t.status}`,
          badge: 'Mesa',
          module: 'pos',
        });
      }
    }

    for (const cu of state.customers) {
      if (
        cu.name.toLowerCase().includes(q) ||
        cu.idNumber.toLowerCase().includes(q) ||
        cu.phone.toLowerCase().includes(q)
      ) {
        results.push({
          id: `sr_cust_${cu.id}`,
          title: cu.name,
          subtitle: `Saldo fiado: ${formatUSD(cu.balance)} · ${cu.phone || cu.idNumber || 'Sin teléfono'}`,
          badge: 'Cliente',
          module: 'customers',
        });
      }
    }

    for (const sup of state.suppliers) {
      if (sup.name.toLowerCase().includes(q) || sup.ruc.toLowerCase().includes(q)) {
        results.push({
          id: `sr_sup_${sup.id}`,
          title: sup.name,
          subtitle: `Por pagar: ${formatUSD(sup.balance)} · RUC ${sup.ruc || 'S/N'}`,
          badge: 'Proveedor',
          module: 'suppliers',
        });
      }
    }

    for (const emp of state.employees || []) {
      if (emp.fullName.toLowerCase().includes(q) || emp.role.toLowerCase().includes(q)) {
        results.push({
          id: `sr_emp_${emp.id}`,
          title: emp.fullName,
          subtitle: `${emp.role} · Tarifa base ${formatUSD(emp.baseRate)}`,
          badge: 'Empleado',
          module: 'employees',
        });
      }
    }

    for (const exp of state.expenses) {
      if (exp.description.toLowerCase().includes(q) || exp.category.toLowerCase().includes(q)) {
        results.push({
          id: `sr_exp_${exp.id}`,
          title: exp.description,
          subtitle: `${exp.category} · ${formatUSD(exp.amount)}`,
          badge: exp.kind === 'gasto' ? 'Gasto' : 'Inversión',
          module: 'purchases',
        });
      }
    }

    for (const sale of state.sales) {
      if (
        sale.invoiceSequential.toLowerCase().includes(q) ||
        sale.customerName.toLowerCase().includes(q) ||
        sale.tabLabel.toLowerCase().includes(q)
      ) {
        results.push({
          id: `sr_sale_${sale.id}`,
          title: `${sale.invoiceSequential} · ${sale.customerName}`,
          subtitle: `${sale.tabLabel} · ${formatUSD(sale.total)}`,
          badge: 'Venta',
          module: 'billing',
        });
      }
    }

    return results.filter((res) => allowedSet.has(res.module)).slice(0, 20);
  }, [searchQuery, state, allowedModules]);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#FAFAFA] text-[#18181B] dark:bg-[#0C0C0E] dark:text-[#FAFAFA]">
      <SidebarNav
        activeModule={activeModule}
        onSelect={handleSelectModule}
        businessName={state.config.businessName}
        logoMediaId={state.config.logoMediaId}
        darkMode={state.config.darkMode}
        onToggleDark={handleToggleDark}
        pinEnabled={hasOwnerPin}
        quickPinRolesEnabled={Boolean(state.config.quickPinRolesEnabled)}
        activeStaffName={activeStaffSession.name}
        activeStaffRole={activeStaffSession.role}
        onLockScreen={() => setIsLocked(true)}
        alertCount={alertCount}
        openTablesCount={openTablesCount}
        pendingTransfersCount={pendingTransfersCount}
        userEmail={user?.email || null}
        saveStatus={saveStatus}
        cashOpen={cashOpen}
        onOpenSearch={() => setSearchOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Persistent ERP Header */}
        <header className="hidden lg:flex sticky top-0 z-20 h-14 px-8 border-b border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-[#71717A] dark:text-[#A1A1AA]">
            <span className="font-semibold text-[#18181B] dark:text-[#FAFAFA]">
              {state.config.businessName}
            </span>
            <span>/</span>
            <span className="text-[#52525B] dark:text-[#A1A1AA]">{activeNav?.label}</span>
            {state.config.quickPinRolesEnabled && (
              <>
                <span>·</span>
                <span className="text-[#71717A] dark:text-[#A1A1AA]">
                  {activeStaffSession.name} ({activeStaffSession.role})
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA] transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Buscar</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] text-[10px] font-mono text-[#71717A]">
                Ctrl+K
              </kbd>
            </button>

            {allowedModules.includes('pos') && (
              <button
                type="button"
                onClick={() => handleSelectModule('pos')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium transition-colors"
              >
                <Beer className="w-3.5 h-3.5" />
                <span>Nueva Mesa / Venta</span>
              </button>
            )}

            <span className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] px-1">
              {cashOpen ? 'Caja abierta' : 'Caja cerrada'}
            </span>
            <SaveStatusBadge status={saveStatus} />
          </div>
        </header>

        {/* Subtle Offline / PWA Service Worker Update Banners */}
        {(!isOnline || hasUpdate) && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4 max-w-7xl w-full mx-auto space-y-2">
            {!isOnline && (
              <div className="px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] flex items-center gap-2 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                <WifiOff className="w-3.5 h-3.5 text-[#9A3412] dark:text-[#D97706] shrink-0" />
                <span>
                  Sin conexión a internet · Tus ventas y cambios se guardan localmente y se sincronizarán al volver la red.
                </span>
              </div>
            )}
            {hasUpdate && (
              <div className="px-3.5 py-2 rounded-md border border-[#9A3412]/40 bg-white dark:bg-[#141416] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#18181B] dark:text-[#FAFAFA] font-medium">
                  Hay una nueva versión disponible del sistema.
                </span>
                <button
                  type="button"
                  onClick={applyUpdate}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Actualizar ahora</span>
                </button>
              </div>
            )}
          </div>
        )}

        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 pb-20 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardView state={state} onNavigate={handleSelectModule} />
          )}
          {activeModule === 'pos' && (
            <PosView
              state={state}
              onUpdateState={handleUpdateState}
              onOpenReceipt={(sale, initialTab = 'ticket') =>
                setReceiptModal({ sale, initialTab })
              }
              onOpenLightbox={setLightboxPayload}
              onNavigate={handleSelectModule}
              activeStaffName={activeStaffSession.name}
            />
          )}
          {activeModule === 'cash' && (
            <CashRegisterView
              state={state}
              onUpdateState={handleUpdateState}
              onOpenLightbox={setLightboxPayload}
            />
          )}
          {activeModule === 'inventory' && (
            <InventoryView state={state} onUpdateState={handleUpdateState} />
          )}
          {activeModule === 'combos' && (
            <CombosView state={state} onUpdateState={handleUpdateState} />
          )}
          {activeModule === 'containers' && (
            <ContainersView state={state} onUpdateState={handleUpdateState} />
          )}
          {activeModule === 'suppliers' && (
            <SuppliersView
              state={state}
              onUpdateState={handleUpdateState}
              onNavigate={handleSelectModule}
            />
          )}
          {activeModule === 'purchases' && (
            <PurchasesExpensesView
              state={state}
              onUpdateState={handleUpdateState}
              onOpenLightbox={setLightboxPayload}
              onNavigate={handleSelectModule}
            />
          )}
          {activeModule === 'employees' && (
            <EmployeesView
              state={state}
              onUpdateState={handleUpdateState}
              onOpenLightbox={setLightboxPayload}
            />
          )}
          {activeModule === 'customers' && (
            <CustomersView
              state={state}
              onUpdateState={handleUpdateState}
              onOpenLightbox={setLightboxPayload}
            />
          )}
          {activeModule === 'transfers' && (
            <TransferReceiptsView
              state={state}
              onUpdateState={handleUpdateState}
              onOpenLightbox={setLightboxPayload}
            />
          )}
          {activeModule === 'billing' && (
            <BillingSriView
              state={state}
              onUpdateState={handleUpdateState}
              onOpenReceipt={(sale, initialTab = 'ride') =>
                setReceiptModal({ sale, initialTab })
              }
            />
          )}
          {activeModule === 'reports' && (
            <ReportsView
              state={state}
              onImportState={(next) => {
                localDirtyRef.current = true;
                setState(next);
              }}
            />
          )}
          {activeModule === 'settings' && (
            <SettingsView
              state={state}
              onUpdateState={handleUpdateState}
              user={user}
              onSignInGoogle={handleSignInGoogle}
              onSignOut={handleSignOut}
              onSyncNow={handleSyncNow}
              syncStatus={syncStatus}
              saveStatus={saveStatus}
              lastSyncAt={lastSyncAt}
              syncDiagnostic={syncDiagnostic}
              onRefreshFirebaseConfig={handleRefreshFirebaseConfig}
            />
          )}
        </main>
      </div>

      {/* Global Search Modal (Ctrl+K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/50 flex items-start justify-center p-4 pt-16"
          onClick={() => setSearchOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Búsqueda rápida en ${state.config.businessName}`}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-xl w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#E7E5E4] dark:border-[#27272A]">
              <Search className="w-4 h-4 text-[#71717A] shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar productos, combos, mesas, clientes, proveedores, empleados o gastos..."
                className="flex-1 bg-transparent text-sm outline-none text-[#18181B] dark:text-[#FAFAFA] placeholder:text-[#71717A]"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Cerrar búsqueda"
                className="p-1 rounded-md text-[#71717A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[#E7E5E4] dark:divide-[#27272A]">
              {!searchQuery.trim() ? (
                <div className="p-6 text-center text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  Escribe para buscar en todo tu negocio (productos, combos, mesas, clientes, proveedores, gastos y personal).
                </div>
              ) : globalSearchResults.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  No se encontraron coincidencias para "{searchQuery}".
                </div>
              ) : (
                globalSearchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => {
                      handleSelectModule(res.module);
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#18181B] dark:text-[#FAFAFA] truncate">
                        {res.title}
                      </p>
                      <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] truncate">
                        {res.subtitle}
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-[#9A3412] dark:text-[#D97706] shrink-0">
                      {res.badge}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {receiptModal && (
        <ReceiptModal
          sale={receiptModal.sale}
          config={state.config}
          initialTab={receiptModal.initialTab}
          onClose={() => setReceiptModal(null)}
        />
      )}

      {lightboxPayload && (
        <MediaLightboxModal
          payload={lightboxPayload}
          onClose={() => setLightboxPayload(null)}
        />
      )}

      {isLocked && hasAnyPin && (
        <PinLockModal
          businessName={state.config.businessName}
          logoMediaId={state.config.logoMediaId}
          expectedPinHash={hasOwnerPin ? state.config.pinHash : ''}
          quickPinRolesEnabled={Boolean(state.config.quickPinRolesEnabled)}
          employees={state.employees}
          onUnlock={(session) => {
            setActiveStaffSession(session);
            setIsLocked(false);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UiFeedbackProvider>
        <BarcitoApp />
      </UiFeedbackProvider>
    </ErrorBoundary>
  );
}
