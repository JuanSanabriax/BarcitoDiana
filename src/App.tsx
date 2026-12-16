import React, { useCallback, useEffect, useState } from 'react';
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
import { SidebarNav } from './components/SidebarNav';
import {
  loadStoreConfigFromFirestore,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  syncStateToFirestore,
  testConnection,
} from './services/firebaseClient';
import { loadLocalState, saveLocalState } from './services/storage';
import type { AppState, ModuleId, Sale } from './types/domain';
import { computeDashboardMetrics } from './utils/accounting';

function BarcitoApp() {
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const initial = loadLocalState();
    const skipPin =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    return Boolean(initial.config.pinEnabled && !skipPin);
  });
  const [receiptModal, setReceiptModal] = useState<{
    sale: Sale;
    initialTab: 'ticket' | 'ride' | 'xml';
  } | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState('');

  // Startup Firebase connectivity check & auth listener
  useEffect(() => {
    testConnection();
    const unsub = subscribeAuth((u) => {
      setUser(u);
    });
    return unsub;
  }, []);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.config.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.config.darkMode]);

  // Persist every state change locally
  useEffect(() => {
    saveLocalState(state);
  }, [state]);

  const handleUpdateState = useCallback((updater: (prev: AppState) => AppState) => {
    setState((prev) => updater(prev));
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
      const u = await signInWithGoogle();
      setUser(u);
      await loadStoreConfigFromFirestore();
      await syncStateToFirestore(state);
      setSyncStatus('Cuenta conectada y datos respaldados en Firebase.');
    } catch (err) {
      setSyncStatus(
        err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión.',
      );
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setUser(null);
    setSyncStatus('Sesión cerrada. Tus datos siguen guardados en este equipo.');
  };

  const handleSyncNow = async () => {
    try {
      setSyncStatus('Sincronizando con Firebase...');
      await syncStateToFirestore(state);
      setSyncStatus('Respaldo en la nube completado.');
    } catch (err) {
      setSyncStatus(
        err instanceof Error ? err.message : 'Error al sincronizar con Firebase.',
      );
    }
  };

  const metrics = computeDashboardMetrics(state);
  const alertCount =
    metrics.lowStockProducts.length +
    metrics.overdueCustomers.length +
    (metrics.pendingContainersCount > 0 ? 1 : 0);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#FAF9F6] text-[#1C1917] dark:bg-[#12100E] dark:text-[#FAFAF9]">
      <SidebarNav
        activeModule={activeModule}
        onSelect={setActiveModule}
        darkMode={state.config.darkMode}
        onToggleDark={handleToggleDark}
        pinEnabled={state.config.pinEnabled}
        onLockScreen={() => setIsLocked(true)}
        alertCount={alertCount}
        openTabsCount={state.openTabs.length}
        userEmail={user?.email || null}
      />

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
          <PurchasesExpensesView state={state} onUpdateState={handleUpdateState} />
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
          />
        )}
      </main>

      {receiptModal && (
        <ReceiptModal
          sale={receiptModal.sale}
          config={state.config}
          initialTab={receiptModal.initialTab}
          onClose={() => setReceiptModal(null)}
        />
      )}

      {isLocked && state.config.pinEnabled && (
        <PinLockModal
          expectedPin={state.config.pinCode}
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
