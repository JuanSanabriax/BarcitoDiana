import React, { useState } from 'react';
import {
  BarChart3,
  Beer,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudOff,
  FileText,
  HardDrive,
  LayoutDashboard,
  Loader2,
  Lock,
  Menu,
  Moon,
  Package,
  Recycle,
  Receipt,
  Settings,
  ShoppingBag,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { ModuleId, SaveStatus } from '../types/domain';

interface NavItem {
  id: ModuleId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Resumen', shortLabel: 'Inicio', icon: LayoutDashboard },
  { id: 'pos', label: 'Punto de Venta', shortLabel: 'Vender', icon: Beer },
  { id: 'cash', label: 'Control de Caja', shortLabel: 'Caja', icon: Wallet },
  { id: 'inventory', label: 'Inventario y Mermas', shortLabel: 'Stock', icon: Package },
  { id: 'containers', label: 'Envases Retornables', shortLabel: 'Envases', icon: Recycle },
  { id: 'customers', label: 'Fiados y Clientes', shortLabel: 'Fiados', icon: Users },
  { id: 'purchases', label: 'Compras y Gastos', shortLabel: 'Compras', icon: ShoppingBag },
  { id: 'billing', label: 'Facturación SRI', shortLabel: 'SRI', icon: FileText },
  { id: 'reports', label: 'Contabilidad', shortLabel: 'Reportes', icon: BarChart3 },
  { id: 'settings', label: 'Configuración', shortLabel: 'Ajustes', icon: Settings },
];

const MOBILE_PRIMARY_TABS: ModuleId[] = ['dashboard', 'pos', 'cash', 'customers'];

export function SaveStatusBadge({ status }: { status: SaveStatus }) {
  const config: Record<
    SaveStatus,
    { label: string; shortLabel: string; className: string; icon: React.ReactNode }
  > = {
    guardado_local: {
      label: 'Guardado localmente',
      shortLabel: 'Local',
      className:
        'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300',
      icon: <HardDrive className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />,
    },
    publicado_nube: {
      label: 'Publicado en la nube',
      shortLabel: 'Nube OK',
      className:
        'border-green-200 dark:border-green-900 bg-green-50 dark:bg-green-950/40 text-green-800 dark:text-green-300',
      icon: <Cloud className="w-3.5 h-3.5 text-green-700 dark:text-green-400 shrink-0" />,
    },
    guardando: {
      label: 'Guardando...',
      shortLabel: 'Guardando',
      className:
        'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
      icon: <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />,
    },
    error_conexion: {
      label: 'Error / Sin conexión',
      shortLabel: 'Sin red',
      className:
        'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300',
      icon: <CloudOff className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0" />,
    },
  };

  const current = config[status];
  return (
    <span
      data-testid="save-status-indicator"
      title={current.label}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap ${current.className}`}
    >
      {current.icon}
      <span className="hidden sm:inline">{current.label}</span>
      <span className="sm:hidden">{current.shortLabel}</span>
    </span>
  );
}

interface SidebarNavProps {
  activeModule: ModuleId;
  onSelect: (id: ModuleId) => void;
  darkMode: boolean;
  onToggleDark: () => void;
  pinEnabled: boolean;
  onLockScreen: () => void;
  alertCount: number;
  openTabsCount: number;
  userEmail: string | null;
  saveStatus: SaveStatus;
  cashOpen: boolean;
}

export function SidebarNav({
  activeModule,
  onSelect,
  darkMode,
  onToggleDark,
  pinEnabled,
  onLockScreen,
  alertCount,
  openTabsCount,
  userEmail,
  saveStatus,
  cashOpen,
}: SidebarNavProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] h-screen sticky top-0">
        <div className="px-5 py-5 border-b border-stone-200 dark:border-stone-800 flex items-center gap-3">
          <img
            src="/src/assets/images/barcito_emblem_1797461123688.jpg"
            alt="Emblema Barcito de Diana"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover border border-stone-200 dark:border-stone-700 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-base font-bold font-display text-stone-900 dark:text-stone-50 truncate">
              Barcito de Diana
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
              Cervecería · Licorería
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-700 text-white dark:bg-amber-600 dark:text-stone-950'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'pos' && openTabsCount > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-amber-100 dark:text-stone-900' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {openTabsCount}
                  </span>
                )}
                {item.id === 'dashboard' && alertCount > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-amber-100 dark:text-stone-900' : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-stone-200 dark:border-stone-800 space-y-2">
          <div className="px-2 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${cashOpen ? 'text-green-600' : 'text-stone-400'}`}
              />
              {cashOpen ? 'Caja abierta' : 'Caja cerrada'}
            </span>
          </div>
          {userEmail && (
            <p className="px-2 text-xs text-stone-500 dark:text-stone-400 truncate">
              Nube · {userEmail}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{darkMode ? 'Modo Claro' : 'Modo Oscuro'}</span>
            </button>
            {pinEnabled && (
              <button
                type="button"
                onClick={onLockScreen}
                aria-label="Bloquear pantalla con PIN"
                className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header (<= 56px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-3 border-b border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1C1917]/95 backdrop-blur-md flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src="/src/assets/images/barcito_emblem_1797461123688.jpg"
            alt="Barcito de Diana"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover border border-stone-200 dark:border-stone-700 shrink-0"
          />
          <span className="text-sm font-bold font-display text-stone-900 dark:text-stone-50 truncate">
            Barcito de Diana
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <SaveStatusBadge status={saveStatus} />
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          {pinEnabled && (
            <button
              type="button"
              onClick={onLockScreen}
              aria-label="Bloquear con PIN"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Abrir menú de módulos"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (56px) */}
      <nav
        aria-label="Navegación rápida móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 dark:bg-[#1C1917]/95 backdrop-blur-md border-t border-stone-200 dark:border-stone-800 grid grid-cols-5 items-center"
      >
        {MOBILE_PRIMARY_TABS.map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          const active = activeModule === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
            !MOBILE_PRIMARY_TABS.includes(activeModule)
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-stone-500 dark:text-stone-400'
          }`}
        >
          <Receipt className="w-5 h-5" />
          <span>Más</span>
        </button>
      </nav>

      {/* Mobile Full Modules Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex justify-end">
          <div className="w-72 max-w-full h-full bg-white dark:bg-[#1C1917] border-l border-stone-200 dark:border-stone-800 p-4 flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-stone-800">
              <span className="font-display font-bold text-stone-900 dark:text-stone-50">
                Módulos · Barcito de Diana
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-600 dark:text-stone-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-3 rounded-xl text-sm font-medium ${
                      active
                        ? 'bg-amber-700 text-white dark:bg-amber-600 dark:text-stone-950'
                        : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 opacity-60" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
