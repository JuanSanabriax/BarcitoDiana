import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon, RefreshCw, Search, Sun, Wallet, WifiOff, X } from 'lucide-react';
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
import { QuickCashModal } from './components/QuickCashModal';
import { QuickGuideBanner } from './components/QuickGuideBanner';
import { ReceiptModal } from './components/ReceiptModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { NAV_ITEMS, SaveStatusBadge, SidebarNav } from './components/SidebarNav';
import { SuppliersView } from './components/SuppliersView';
import { UiFeedbackProvider } from './components/ToastContext';
import { TransferReceiptsView } from './components/TransferReceiptsView';
import {
  seedInitialProductsIfEmpty,
  subscribeAllCollectionsRealtime,
  syncStateToFirestore,
} from './services/firebaseClient';
import {
  getLocalTodayKey,
  loadLocalState,
  resetTableCustomerNamesForNewDay,
  saveLocalState,
} from './services/storage';
import type { AppState, ModuleId, Sale, SaveStatus } from './types/domain';
import {
  computeDashboardMetrics,
  formatUSD,
  getAllowedModulesForRole,
} from './utils/accounting';
import { useOnlineStatus, useServiceWorkerUpdate } from './utils/pwa';
import { isTableOpenForPos } from './utils/posHelpers';

interface GlobalSearchResult {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  module: ModuleId;
}

function BarcitoApp() {
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [activeModule, setActiveModule] = useState<ModuleId>('pos');
  const [activeStaffSession, setActiveStaffSession] = useState<UnlockedStaffSession>({
    name: 'Propietario',
    role: 'Administrador',
  });
  const [isLocked, setIsLocked] = useState<boolean>(true);
  const [quickCashOpen, setQuickCashOpen] = useState(false);
  const [receiptModal, setReceiptModal] = useState<{
    sale: Sale;
    initialTab: 'ticket' | 'ride' | 'xml';
  } | null>(null);
  const [lightboxPayload, setLightboxPayload] = useState<LightboxPayload | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('guardado_local');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  const { hasUpdate, applyUpdate } = useServiceWorkerUpdate();
  const isOnline = useOnlineStatus();

  const applyingRemoteRef = useRef(false);
  const lastLocalEditMsRef = useRef<number>(0);
  const syncTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const allowedModules = useMemo(
    () => getAllowedModulesForRole(activeStaffSession.role),
    [activeStaffSession.role],
  );

  useEffect(() => {
    if (!allowedModules.includes(activeModule)) {
      setActiveModule(allowedModules[0] || 'pos');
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

  // Sync theme class on <html> (dark Obsidian & Gold default)
  useEffect(() => {
    const root = document.documentElement;
    if (state.config.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.config.darkMode]);

  // Daily cleanup check (clears leftover table customer names from previous day)
  useEffect(() => {
    const todayKey = getLocalTodayKey();
    setState((prev) => {
      const { state: cleaned, didReset } = resetTableCustomerNamesForNewDay(prev, todayKey);
      return didReset ? cleaned : prev;
    });
  }, []);

  // Direct Firestore real-time connection (no Firebase Auth; seeds 15 products ONLY if empty)
  useEffect(() => {
    let active = true;
    void seedInitialProductsIfEmpty();

    const unsub = subscribeAllCollectionsRealtime({
      onPatch: (patch, source) => {
        if (!active) return;
        // Avoid stomping optimistic edits made in the last 900ms
        if (Date.now() - lastLocalEditMsRef.current < 900 && source !== 'configuracion') {
          return;
        }
        applyingRemoteRef.current = true;
        setState((prev) => {
          const merged: AppState = {
            ...prev,
            ...patch,
            config: patch.config ? { ...prev.config, ...patch.config } : prev.config,
          };
          saveLocalState(merged);
          return merged;
        });
      },
      onSynced: () => {
        if (!active) return;
        setLastSyncAt(new Date().toISOString());
        setSaveStatus('publicado_nube');
      },
      onError: () => {
        if (!active) return;
        setSaveStatus('error_conexion');
      },
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Persist locally on every edit + debounced push to Firestore collections
  useEffect(() => {
    if (applyingRemoteRef.current) {
      applyingRemoteRef.current = false;
      return;
    }

    const ok = saveLocalState(state);
    if (!ok) {
      setSaveStatus('error_conexion');
      return;
    }

    if (!isOnline) {
      setSaveStatus('guardado_local');
      return;
    }

    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(async () => {
      try {
        setSaveStatus('guardando');
        await syncStateToFirestore(stateRef.current);
        setLastSyncAt(new Date().toISOString());
        setSaveStatus('publicado_nube');
      } catch {
        setSaveStatus('error_conexion');
      }
    }, 450);

    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [state, isOnline]);

  // Global Ctrl+K search shortcut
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

  const handleUpdateState = useCallback((updater: (prev: AppState) => AppState) => {
    lastLocalEditMsRef.current = Date.now();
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

  const handleSyncNow = async () => {
    try {
      setSaveStatus('guardando');
      await syncStateToFirestore(stateRef.current);
      setLastSyncAt(new Date().toISOString());
      setSaveStatus('publicado_nube');
    } catch {
      setSaveStatus('error_conexion');
    }
  };

  const metrics = computeDashboardMetrics(state);
  const cashOpen = state.cashSessions.some((s) => s.status === 'abierta');
  const alertCount =
    metrics.lowStockProducts.length +
    metrics.overdueCustomers.length +
    metrics.overduePurchasesCount +
    (metrics.pendingContainersCount > 0 ? 1 : 0);

  const openTablesCount = state.tables.filter(isTableOpenForPos).length;

  const pendingTransfersCount = useMemo(() => {
    let count = 0;
    for (const s of state.sales) {
      if (
        s.status !== 'anulada' &&
        s.transferPaid > 0 &&
        (s.transferStatus || 'pendiente') === 'pendiente'
      ) {
        count += 1;
      }
    }
    for (const e of state.expenses) {
      if (e.method === 'transferencia' && e.transferStatus === 'pendiente') count += 1;
    }
    for (const p of state.purchases) {
      if (
        p.paymentMethod === 'transferencia' &&
        p.paidAmount > 0 &&
        p.transferStatus === 'pendiente'
      ) {
        count += 1;
      }
    }
    for (const pay of state.payrollPayments || []) {
      if (
        pay.method === 'transferencia' &&
        pay.amount > 0 &&
        pay.transferStatus === 'pendiente'
      ) {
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
      if (t.name.toLowerCase().includes(q) || (t.customerName || '').toLowerCase().includes(q)) {
        results.push({
          id: `sr_table_${t.id}`,
          title: t.name,
          subtitle: `${t.customerName ? `${t.customerName} · ` : ''}${t.items.length} ítem(s) · ${t.status}`,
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
          subtitle: `Saldo fiado: ${formatUSD(cu.balance)}`,
          badge: 'Cliente',
          module: 'customers',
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
  const isPosWide = activeModule === 'pos';

  return (
    <div
      className={`min-h-screen flex flex-col lg:flex-row bg-[#F7F6F2] text-[#161618] dark:bg-[#0A0A0C] dark:text-[#F6F4EE] ${
        isPosWide ? 'lg:h-screen lg:overflow-hidden' : ''
      }`}
    >
      <SidebarNav
        activeModule={activeModule}
        onSelect={handleSelectModule}
        businessName={state.config.businessName}
        logoMediaId={state.config.logoMediaId}
        darkMode={state.config.darkMode}
        onToggleDark={handleToggleDark}
        activeStaffRole={activeStaffSession.role}
        onLockScreen={() => setIsLocked(true)}
        alertCount={alertCount}
        openTablesCount={openTablesCount}
        pendingTransfersCount={pendingTransfersCount}
        saveStatus={saveStatus}
        cashOpen={cashOpen}
        onOpenSearch={() => setSearchOpen(true)}
      />

      <div className={`flex-1 min-w-0 min-h-0 flex flex-col ${isPosWide ? 'lg:overflow-hidden' : ''}`}>
        {/* Desktop Persistent Executive Header */}
        <header className="hidden lg:flex shrink-0 sticky top-0 z-20 h-13 px-5 border-b border-[#E5DFD2] dark:border-[#D4AF37]/15 bg-white/95 dark:bg-[#0E0E12]/95 backdrop-blur-sm items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-[#71717A] dark:text-[#A8A398] min-w-0">
            <span className="font-semibold text-[#161618] dark:text-[#F5D77F] truncate">
              {state.config.businessName}
            </span>
            <span>/</span>
            <span className="text-[#52525B] dark:text-[#D6D3C9] font-medium whitespace-nowrap">
              {activeNav?.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="btn-tactile inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#141419] text-xs text-[#52525B] dark:text-[#B8B4A8] hover:border-[#D4AF37]/50 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Buscar</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#0A0A0C] border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-[10px] font-mono text-[#71717A]">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setQuickCashOpen(true)}
              data-testid="topbar-cash-button"
              className={`btn-tactile inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                cashOpen
                  ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:border-emerald-400'
                  : 'border-[#D4AF37]/45 bg-[#D4AF37]/10 text-[#9A6B12] dark:text-[#F5D77F] hover:border-[#D4AF37]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span>{cashOpen ? 'Caja abierta · Cerrar' : 'Caja cerrada · Abrir'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleDark}
              data-testid="topbar-theme-toggle"
              aria-label={state.config.darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={state.config.darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="btn-tactile inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#141419] text-xs font-medium text-[#52525B] dark:text-[#D6D3C9] hover:border-[#D4AF37]/50 whitespace-nowrap"
            >
              {state.config.darkMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#F5D77F]" />
                  <span>Claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#9A6B12]" />
                  <span>Oscuro</span>
                </>
              )}
            </button>

            <SaveStatusBadge status={saveStatus} />
          </div>
        </header>

        {/* Mobile Quick Cash Bar */}
        <div className="lg:hidden shrink-0 px-3 pt-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setQuickCashOpen(true)}
            className={`btn-tactile flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold ${
              cashOpen
                ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                : 'border-[#D4AF37]/45 bg-[#D4AF37]/10 text-[#9A6B12] dark:text-[#F5D77F]'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>{cashOpen ? 'Caja abierta · Cerrar / Arqueo' : 'Caja cerrada · Abrir Caja'}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleDark}
            aria-label={state.config.darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className="btn-tactile shrink-0 p-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-white dark:bg-[#141419] text-[#52525B] dark:text-[#F5D77F]"
          >
            {state.config.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Offline / PWA Update Banners */}
        {(!isOnline || hasUpdate) && (
          <div className={`px-3 sm:px-5 pt-3 w-full mx-auto space-y-2 ${isPosWide ? 'max-w-[1920px]' : 'max-w-7xl'}`}>
            {!isOnline && (
              <div className="surface-card px-3.5 py-2 rounded-lg flex items-center gap-2 text-xs text-[#52525B] dark:text-[#D6D3C9]">
                <WifiOff className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span>
                  Sin conexión · Tus ventas se guardan localmente y se sincronizarán al volver la red.
                </span>
              </div>
            )}
            {hasUpdate && (
              <div className="surface-card px-3.5 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium">Hay una nueva versión disponible del sistema.</span>
                <button
                  type="button"
                  onClick={applyUpdate}
                  className="btn-primary inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Actualizar ahora</span>
                </button>
              </div>
            )}
          </div>
        )}

        <main
          className={`flex-1 min-w-0 w-full mx-auto ${
            isPosWide
              ? 'min-h-0 px-3 sm:px-4 py-2.5 pb-16 lg:pb-3 max-w-[1920px] lg:overflow-hidden flex flex-col'
              : 'px-4 sm:px-6 lg:px-8 py-5 pb-20 lg:pb-8 max-w-7xl'
          }`}
        >
          {!isPosWide && (
            <QuickGuideBanner
              firstUseAt={state.config.firstUseAt}
              guideDismissed={state.config.guideDismissed}
              guideMinimizedDate={state.config.guideMinimizedDate}
              onMinimizeToday={() =>
                handleUpdateState((prev) => ({
                  ...prev,
                  config: { ...prev.config, guideMinimizedDate: getLocalTodayKey() },
                }))
              }
              onDismissForever={() =>
                handleUpdateState((prev) => ({
                  ...prev,
                  config: { ...prev.config, guideDismissed: true },
                }))
              }
              onNavigate={handleSelectModule}
            />
          )}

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
            <ReportsView state={state} onImportState={(next) => setState(next)} />
          )}
          {activeModule === 'settings' && (
            <SettingsView
              state={state}
              onUpdateState={handleUpdateState}
              onSyncNow={handleSyncNow}
              saveStatus={saveStatus}
              lastSyncAt={lastSyncAt}
            />
          )}
        </main>
      </div>

      {/* Global Search Modal (Ctrl+K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 flex items-start justify-center p-4 pt-16"
          onClick={() => setSearchOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Búsqueda rápida en ${state.config.businessName}`}
            className="surface-card rounded-xl max-w-xl w-full overflow-hidden border border-[#D4AF37]/30"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#E5DFD2] dark:border-[#D4AF37]/15">
              <Search className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar productos, combos, mesas, clientes o ventas..."
                className="flex-1 bg-transparent text-sm outline-none text-[#161618] dark:text-[#F6F4EE] placeholder:text-[#71717A]"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Cerrar búsqueda"
                className="p-1 rounded-lg text-[#71717A] hover:text-[#161618] dark:hover:text-[#F6F4EE]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[#E5DFD2] dark:divide-[#D4AF37]/10">
              {!searchQuery.trim() ? (
                <div className="p-6 text-center text-xs text-[#71717A] dark:text-[#A8A398]">
                  Escribe para buscar en todo tu negocio.
                </div>
              ) : globalSearchResults.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#71717A] dark:text-[#A8A398]">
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
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F7F6F2] dark:hover:bg-[#1A1A22] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{res.title}</p>
                      <p className="text-xs text-[#71717A] dark:text-[#A8A398] truncate">
                        {res.subtitle}
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-[#9A6B12] dark:text-[#F5D77F] shrink-0">
                      {res.badge}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {quickCashOpen && (
        <QuickCashModal
          state={state}
          onUpdateState={handleUpdateState}
          onClose={() => setQuickCashOpen(false)}
        />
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

      {isLocked && (
        <PinLockModal
          businessName={state.config.businessName}
          logoMediaId={state.config.logoMediaId}
          expectedPinHash={state.config.pinHash}
          quickPinRolesEnabled={Boolean(state.config.quickPinRolesEnabled)}
          employees={state.employees}
          onUnlock={(session) => {
            setActiveStaffSession(session);
            setActiveModule('pos');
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
