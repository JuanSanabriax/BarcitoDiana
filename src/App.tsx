import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { BillingSriView } from './components/BillingSriView';
import { CashRegisterView } from './components/CashRegisterView';
import { ContainersView } from './components/ContainersView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryView } from './components/InventoryView';
import { PinLockModal } from './components/PinLockModal';
import { PosView } from './components/PosView';
import { PurchasesExpensesView } from './components/PurchasesExpensesView';
import { ReceiptModal } from './components/ReceiptModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { NAV_ITEMS, SaveStatusBadge, SidebarNav } from './components/SidebarNav';
import {
  loadStoreConfigFromFirestore,
  refreshFirebaseRuntime,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  subscribeStoreRealtime,
  syncStateToFirestore,
  testConnection,
} from './services/firebaseClient';
import { loadLocalState, saveLocalState } from './services/storage';
import type { AppState, ModuleId, Sale, SaveStatus } from './types/domain';
import { computeDashboardMetrics } from './utils/accounting';

function BarcitoApp() {
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const initial = loadLocalState();
    const skipPin =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    return Boolean(initial.config.pinEnabled && initial.config.pinHash && !skipPin);
  });
  const [receiptModal, setReceiptModal] = useState<{
    sale: Sale;
    initialTab: 'ticket' | 'ride' | 'xml';
  } | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('guardado_local');
  const [firebaseEpoch, setFirebaseEpoch] = useState(0);

  const applyingRemoteRef = useRef(false);
  const lastSerializedRef = useRef<string>('');
  const syncTimerRef = useRef<number | null>(null);

  // Startup Firebase connectivity check & auth listener
  useEffect(() => {
    testConnection();
    const unsub = subscribeAuth((u) => {
      setUser(u);
      if (!u) {
        setSaveStatus('guardado_local');
      }
    });
    return unsub;
  }, [firebaseEpoch]);

  // Real-time Firestore listener when user is authenticated
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeStoreRealtime(
      user.uid,
      (remoteState) => {
        const remoteStr = JSON.stringify(remoteState);
        if (remoteStr === lastSerializedRef.current) return;
        applyingRemoteRef.current = true;
        lastSerializedRef.current = remoteStr;
        saveLocalState(remoteState);
        setState(remoteState);
        setSaveStatus('publicado_nube');
      },
      () => {
        setSaveStatus('error_conexion');
      },
    );
    return unsub;
  }, [user, firebaseEpoch]);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.config.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.config.darkMode]);

  // Persist every state change atomically locally + sync to Firestore if connected
  useEffect(() => {
    const serialized = JSON.stringify(state);
    if (applyingRemoteRef.current) {
      applyingRemoteRef.current = false;
      return;
    }

    const ok = saveLocalState(state);
    lastSerializedRef.current = serialized;
    if (!ok) {
      setSaveStatus('error_conexion');
      return;
    }

    if (!user) {
      setSaveStatus('guardado_local');
      return;
    }

    setSaveStatus('guardando');
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(async () => {
      try {
        await syncStateToFirestore(state);
        setSaveStatus('publicado_nube');
      } catch {
        setSaveStatus('error_conexion');
      }
    }, 350);

    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [state, user]);

  const handleUpdateState = useCallback((updater: (prev: AppState) => AppState) => {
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
      setSyncStatus('Conectando con Google...');
      setSaveStatus('guardando');
      const u = await signInWithGoogle();
      setUser(u);
      const remote = await loadStoreConfigFromFirestore();
      if (remote) {
        const localIsEmpty =
          state.products.length === 0 &&
          state.sales.length === 0 &&
          state.customers.length === 0 &&
          state.cashSessions.length === 0;
        if (localIsEmpty) {
          applyingRemoteRef.current = true;
          saveLocalState(remote);
          setState(remote);
        } else {
          await syncStateToFirestore(state);
        }
      } else {
        await syncStateToFirestore(state);
      }
      setSaveStatus('publicado_nube');
      setSyncStatus('Cuenta conectada y sincronizada en tiempo real con Firebase.');
    } catch (err) {
      setSaveStatus('error_conexion');
      setSyncStatus(
        err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión.',
      );
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setUser(null);
    setSaveStatus('guardado_local');
    setSyncStatus('Sesión cerrada. Tus datos siguen guardados localmente en este equipo.');
  };

  const handleSyncNow = async () => {
    try {
      setSaveStatus('guardando');
      setSyncStatus('Publicando en Firebase...');
      await syncStateToFirestore(state);
      setSaveStatus('publicado_nube');
      setSyncStatus('Respaldo en la nube publicado.');
    } catch (err) {
      setSaveStatus('error_conexion');
      setSyncStatus(
        err instanceof Error ? err.message : 'Error al sincronizar con Firebase.',
      );
    }
  };

  const handleRefreshFirebaseConfig = () => {
    refreshFirebaseRuntime();
    setUser(null);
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

  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#FAF9F6] text-[#1C1917] dark:bg-[#12100E] dark:text-[#FAFAF9]">
      <SidebarNav
        activeModule={activeModule}
        onSelect={setActiveModule}
        darkMode={state.config.darkMode}
        onToggleDark={handleToggleDark}
        pinEnabled={state.config.pinEnabled && Boolean(state.config.pinHash)}
        onLockScreen={() => setIsLocked(true)}
        alertCount={alertCount}
        openTabsCount={state.openTabs.length}
        userEmail={user?.email || null}
        saveStatus={saveStatus}
        cashOpen={cashOpen}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Persistent Header with Real-Time Save Status Indicator */}
        <header className="hidden lg:flex sticky top-0 z-20 h-14 px-8 border-b border-stone-200 dark:border-stone-800 bg-[#FAF9F6]/90 dark:bg-[#12100E]/90 backdrop-blur-md items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
            <span className="font-semibold text-stone-800 dark:text-stone-200">
              {state.config.businessName}
            </span>
            <span>/</span>
            <span>{activeNav?.label}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
              {cashOpen ? 'Caja abierta' : 'Caja cerrada'}
            </span>
            <SaveStatusBadge status={saveStatus} />
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 pb-20 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardView state={state} onNavigate={setActiveModule} />
          )}
          {activeModule === 'pos' && (
            <PosView
              state={state}
              onUpdateState={handleUpdateState}
              onOpenReceipt={(sale, initialTab = 'ticket') =>
                setReceiptModal({ sale, initialTab })
              }
              onNavigate={setActiveModule}
            />
          )}
          {activeModule === 'cash' && (
            <CashRegisterView state={state} onUpdateState={handleUpdateState} />
          )}
          {activeModule === 'inventory' && (
            <InventoryView state={state} onUpdateState={handleUpdateState} />
          )}
          {activeModule === 'containers' && (
            <ContainersView state={state} onUpdateState={handleUpdateState} />
          )}
          {activeModule === 'customers' && (
            <CustomersView state={state} onUpdateState={handleUpdateState} />
          )}
          {activeModule === 'purchases' && (
            <PurchasesExpensesView
              state={state}
              onUpdateState={handleUpdateState}
              onNavigate={setActiveModule}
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
              user={user}
              onSignInGoogle={handleSignInGoogle}
              onSignOut={handleSignOut}
              onSyncNow={handleSyncNow}
              syncStatus={syncStatus}
              saveStatus={saveStatus}
              onRefreshFirebaseConfig={handleRefreshFirebaseConfig}
            />
          )}
        </main>
      </div>

      {receiptModal && (
        <ReceiptModal
          sale={receiptModal.sale}
          config={state.config}
          initialTab={receiptModal.initialTab}
          onClose={() => setReceiptModal(null)}
        />
      )}

      {isLocked && state.config.pinEnabled && state.config.pinHash && (
        <PinLockModal
          expectedPinHash={state.config.pinHash}
          onUnlock={() => setIsLocked(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BarcitoApp />
    </ErrorBoundary>
  );
}
