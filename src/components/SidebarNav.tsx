import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Beer,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  Lock,
  Menu,
  Moon,
  Package,
  Recycle,
  Settings,
  ShoppingBag,
  Sun,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { ModuleId, SaveStatus, StaffSystemRole } from '../types/domain';
import { getAllowedModulesForRole } from '../utils/accounting';
import { BrandLogo } from './BrandLogo';

interface NavItem {
  id: ModuleId;
  label: string;
  shortLabel: string;
  group: 'dia' | 'admin';
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  // DÍA A DÍA (siempre visible, botones grandes)
  { id: 'pos', label: 'Vender', shortLabel: 'Vender', group: 'dia', icon: Beer },
  { id: 'cash', label: 'Caja del Día', shortLabel: 'Caja', group: 'dia', icon: Wallet },
  { id: 'inventory', label: 'Inventario', shortLabel: 'Stock', group: 'dia', icon: Package },
  { id: 'customers', label: 'Fiados', shortLabel: 'Fiados', group: 'dia', icon: Users },
  { id: 'purchases', label: 'Gastos y Compras', shortLabel: 'Gastos', group: 'dia', icon: ShoppingBag },
  // ADMINISTRACIÓN (plegable)
  { id: 'dashboard', label: 'Resumen y Ganancias', shortLabel: 'Resumen', group: 'admin', icon: BarChart3 },
  { id: 'transfers', label: 'Transferencias', shortLabel: 'Bancos', group: 'admin', icon: ArrowLeftRight },
  { id: 'employees', label: 'Empleados', shortLabel: 'Equipo', group: 'admin', icon: UserCheck },
  { id: 'combos', label: 'Combos y Promos', shortLabel: 'Combos', group: 'admin', icon: Layers },
  { id: 'containers', label: 'Envases', shortLabel: 'Envases', group: 'admin', icon: Recycle },
  { id: 'suppliers', label: 'Proveedores', shortLabel: 'Prov.', group: 'admin', icon: Truck },
  { id: 'billing', label: 'Facturación SRI', shortLabel: 'SRI', group: 'admin', icon: FileText },
  { id: 'settings', label: 'Configuración', shortLabel: 'Ajustes', group: 'admin', icon: Settings },
];

const MOBILE_PRIMARY_TABS: ModuleId[] = ['pos', 'cash', 'inventory', 'customers'];

export function SaveStatusBadge({ status }: { status: SaveStatus }) {
  const isSynced = status === 'publicado_nube';
  const isSaving = status === 'guardando';
  const dotClass = isSynced
    ? 'bg-emerald-500'
    : isSaving
      ? 'bg-[#D6AC4F]'
      : 'bg-[#A1A1AA] dark:bg-[#8E8777]';
  const label = isSynced ? 'Sincronizado' : 'Local';

  return (
    <span
      data-testid="save-status-indicator"
      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A5246] dark:text-[#CFC6B4] whitespace-nowrap select-none"
    >
      <span className={`w-2 h-2 rounded-full ${dotClass} shrink-0`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

interface SidebarNavProps {
  activeModule: ModuleId;
  onSelect: (id: ModuleId) => void;
  businessName: string;
  logoMediaId?: string;
  darkMode: boolean;
  onToggleDark: () => void;
  activeStaffRole: StaffSystemRole;
  onLockScreen: () => void;
  alertCount: number;
  openTablesCount: number;
  pendingTransfersCount: number;
  saveStatus: SaveStatus;
  cashOpen: boolean;
  onOpenSearch?: () => void;
  onOpenCash?: () => void;
}

export function SidebarNav({
  activeModule,
  onSelect,
  businessName,
  logoMediaId,
  darkMode,
  onToggleDark,
  activeStaffRole,
  onLockScreen,
  alertCount,
  openTablesCount,
  pendingTransfersCount,
  saveStatus,
  cashOpen,
  onOpenCash,
}: SidebarNavProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  // Auto-compact sidebar on iPad landscape (1024–1279px) so POS 3 columns stay spacious
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 && window.innerWidth < 1280 : false,
  );

  const activeIsAdmin = NAV_ITEMS.some(
    (n) => (n.id === activeModule || (activeModule === 'reports' && n.id === 'dashboard')) && n.group === 'admin',
  );
  const [adminExpanded, setAdminExpanded] = useState<boolean>(activeIsAdmin);

  useEffect(() => {
    if (activeIsAdmin) {
      setAdminExpanded(true);
    }
  }, [activeIsAdmin]);

  const allowedModules = useMemo(
    () => new Set(getAllowedModulesForRole(activeStaffRole)),
    [activeStaffRole],
  );

  const visibleDiaItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.group === 'dia' && allowedModules.has(item.id)),
    [allowedModules],
  );

  const visibleAdminItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.group === 'admin' && allowedModules.has(item.id)),
    [allowedModules],
  );

  const isNavItemActive = (id: ModuleId) =>
    activeModule === id || (activeModule === 'reports' && id === 'dashboard');

  const renderCount = (id: ModuleId, active: boolean) => {
    let val = 0;
    if (id === 'pos') val = openTablesCount;
    else if (id === 'dashboard') val = alertCount;
    else if (id === 'transfers') val = pendingTransfersCount;
    if (val <= 0) return null;

    return (
      <span
        className={`text-[11px] font-mono tabular-nums font-bold ${
          active
            ? 'text-[#110F0A]'
            : id === 'dashboard'
              ? 'text-red-600 dark:text-red-400'
              : 'text-[#8A5E14] dark:text-[#F1D99A]'
        }`}
      >
        {val}
      </span>
    );
  };

  const renderThemeToggle = () => (
    <div className="surface-inset grid grid-cols-2 gap-1 p-1 rounded-xl">
      <button
        type="button"
        onClick={() => {
          if (!darkMode) onToggleDark();
        }}
        className={`btn-tactile flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold ${
          darkMode
            ? 'bg-gradient-to-b from-[#2A2F3A] to-[#1A1D24] text-[#F1D99A] border border-[#C89F46]/40'
            : 'text-[#5A5246] hover:text-[#181512] shadow-none'
        }`}
      >
        <Moon className="w-3.5 h-3.5 shrink-0" />
        <span>Oscuro</span>
      </button>
      <button
        type="button"
        onClick={() => {
          if (darkMode) onToggleDark();
        }}
        className={`btn-tactile flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold ${
          !darkMode
            ? 'bg-white text-[#181512] border border-[#C89F46]/35'
            : 'text-[#ACA391] hover:text-[#F6F2E8] shadow-none'
        }`}
      >
        <Sun className="w-3.5 h-3.5 shrink-0" />
        <span>Claro</span>
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop & iPad Landscape Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 border-r border-black/10 dark:border-white/8 bg-[#FAF7F2] dark:bg-[#0E1015] h-[100dvh] sticky top-0 transition-all duration-200 shadow-[4px_0_24px_-16px_rgba(0,0,0,0.5)] ${
          collapsed ? 'lg:w-[74px]' : 'lg:w-64'
        }`}
      >
        <div
          className={`border-b border-black/8 dark:border-white/8 flex items-center ${
            collapsed ? 'flex-col justify-center gap-1.5 px-2 py-2.5' : 'justify-between gap-2 px-3.5 py-4'
          }`}
        >
          <BrandLogo
            logoMediaId={logoMediaId}
            businessName={businessName}
            subtitle={collapsed ? undefined : cashOpen ? 'Caja abierta' : 'Caja cerrada'}
            compact={collapsed}
          />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expandir menú' : 'Reducir menú'}
            className={`btn-tactile rounded-lg border border-black/10 dark:border-white/10 text-[#6D6557] dark:text-[#ACA391] hover:text-[#181512] dark:hover:text-[#F6F2E8] shrink-0 ${
              collapsed ? 'p-1 w-9 h-7 flex items-center justify-center' : 'p-1.5'
            }`}
          >
            {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
          </button>
        </div>

        <nav
          className={`flex-1 overflow-y-auto ${
            collapsed ? 'px-2.5 py-2.5 space-y-2.5' : 'px-3 py-4 space-y-5'
          }`}
          aria-label="Menú principal"
        >
          {/* Bloque 1: DÍA A DÍA */}
          <div className={collapsed ? 'space-y-1' : 'space-y-1.5'}>
            {!collapsed && (
              <p className="px-2.5 pb-0.5 text-[11px] font-semibold tracking-wider text-[#8A5E14] dark:text-[#C89F46]">
                DÍA A DÍA
              </p>
            )}
            {visibleDiaItems.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => onSelect(item.id)}
                  className={`btn-tactile w-full flex items-center ${
                    collapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-3'
                  } gap-3 rounded-xl text-sm font-semibold whitespace-nowrap ${
                    active
                      ? 'btn-primary'
                      : 'text-[#2D2820] dark:text-[#EAE4D6] bg-white/70 dark:bg-[#161920] border border-black/8 dark:border-white/7 hover:border-[#C89F46]/45'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4.5 h-4.5 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && renderCount(item.id, active)}
                </button>
              );
            })}
          </div>

          {/* Bloque 2: ADMINISTRACIÓN (plegable) */}
          {visibleAdminItems.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-black/8 dark:border-white/8">
              {!collapsed ? (
                <button
                  type="button"
                  aria-expanded={adminExpanded}
                  onClick={() => setAdminExpanded((prev) => !prev)}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold tracking-wider text-[#6D6557] dark:text-[#9E9583] hover:text-[#181512] dark:hover:text-[#F6F2E8]"
                >
                  <span>ADMINISTRACIÓN</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      adminExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              ) : null}

              {(collapsed || adminExpanded) && (
                <div className="space-y-1 pt-0.5">
                  {visibleAdminItems.map((item) => {
                    const Icon = item.icon;
                    const active = isNavItemActive(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={collapsed ? item.label : undefined}
                        onClick={() => onSelect(item.id)}
                        className={`btn-tactile w-full flex items-center ${
                          collapsed ? 'justify-center px-2 py-2' : 'justify-between px-3 py-2.5'
                        } gap-2.5 rounded-xl text-[13px] font-medium whitespace-nowrap ${
                          active
                            ? 'btn-primary font-semibold'
                            : 'text-[#5A5246] dark:text-[#BEB5A3] hover:text-[#181512] dark:hover:text-[#F6F2E8] hover:bg-black/5 dark:hover:bg-white/5 shadow-none'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </span>
                        {!collapsed && renderCount(item.id, active)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* Pie limpio del menú lateral: SOLO Oscuro/Claro y Bloquear */}
        <div className="p-3 border-t border-black/8 dark:border-white/8 space-y-2">
          {collapsed ? (
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Cambiar a Claro' : 'Cambiar a Oscuro'}
              title={darkMode ? 'Claro' : 'Oscuro'}
              className="btn-tactile w-full flex items-center justify-center p-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#161920] text-[#8A5E14] dark:text-[#F1D99A]"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          ) : (
            renderThemeToggle()
          )}
          <button
            type="button"
            onClick={onLockScreen}
            title="Bloquear"
            aria-label="Bloquear"
            className="btn-tactile w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-[#161920] text-xs font-semibold text-[#5A5246] dark:text-[#D9D1C1] hover:border-[#C89F46]/50 whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>Bloquear</span>}
          </button>
        </div>
      </aside>

      {/* Mobile & iPad Portrait Single Compact Header (saves ~50px vertical space) */}
      <header className="lg:hidden shrink-0 sticky top-0 z-30 h-13 px-2.5 sm:px-3.5 border-b border-black/10 dark:border-white/8 bg-[#FAF7F2]/95 dark:bg-[#0E1015]/95 backdrop-blur-sm flex items-center justify-between gap-2">
        <div className="min-w-0 shrink">
          <BrandLogo logoMediaId={logoMediaId} businessName={businessName} size="sm" />
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenCash && (
            <button
              type="button"
              onClick={onOpenCash}
              aria-label={cashOpen ? 'Caja abierta · Cerrar' : 'Caja cerrada · Abrir'}
              className={`btn-tactile h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                cashOpen
                  ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'border-[#D4AF37]/45 bg-[#D4AF37]/12 text-[#8A5E14] dark:text-[#F5D77F]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {cashOpen ? 'Caja abierta' : 'Abrir Caja'}
              </span>
              <span className="sm:hidden">
                {cashOpen ? 'Abierta' : 'Caja'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className="btn-tactile h-10 w-10 flex items-center justify-center rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#181B22] text-[#8A5E14] dark:text-[#F5D77F]"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <span className="hidden sm:inline-flex">
            <SaveStatusBadge status={saveStatus} />
          </span>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Abrir menú"
            className="btn-tactile h-10 w-10 flex items-center justify-center rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#181B22] text-[#181512] dark:text-[#F6F2E8]"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile & iPad Portrait Bottom Tab Bar (safe-area aware) */}
      <nav
        aria-label="Navegación rápida móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#FAF7F2]/98 dark:bg-[#0E1015]/98 backdrop-blur-sm border-t border-black/10 dark:border-white/8 grid grid-cols-5 items-center pb-safe"
        style={{ minHeight: '56px' }}
      >
        {MOBILE_PRIMARY_TABS.filter((id) => allowedModules.has(id)).map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          const active = isNavItemActive(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`h-14 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                active ? 'text-[#8A5E14] dark:text-[#F1D99A]' : 'text-[#6D6557] dark:text-[#9E9583]'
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
          className={`h-14 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
            !MOBILE_PRIMARY_TABS.includes(activeModule)
              ? 'text-[#8A5E14] dark:text-[#F1D99A]'
              : 'text-[#6D6557] dark:text-[#9E9583]'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>Más</span>
        </button>
      </nav>

      {/* Mobile Full Modules Drawer */}
      {mobileDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/75 flex justify-end"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="w-80 max-w-[90vw] h-full bg-[#FAF7F2] dark:bg-[#0E1015] border-l border-black/10 dark:border-white/10 p-4 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-black/8 dark:border-white/8">
              <BrandLogo
                logoMediaId={logoMediaId}
                businessName={businessName}
                subtitle={cashOpen ? 'Caja abierta' : 'Caja cerrada'}
                size="sm"
              />
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5A5246] dark:text-[#D9D1C1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-5">
              <div className="space-y-1.5">
                <p className="px-2 text-[11px] font-semibold tracking-wider text-[#8A5E14] dark:text-[#C89F46]">
                  DÍA A DÍA
                </p>
                {visibleDiaItems.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        setMobileDrawerOpen(false);
                      }}
                      className={`btn-tactile w-full flex items-center justify-between px-3 py-3 rounded-xl text-sm font-semibold ${
                        active
                          ? 'btn-primary'
                          : 'bg-white dark:bg-[#161920] border border-black/8 dark:border-white/7 text-[#181512] dark:text-[#F6F2E8]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4.5 h-4.5" />
                        <span>{item.label}</span>
                      </span>
                      {renderCount(item.id, active) || <ChevronRight className="w-4 h-4 opacity-40" />}
                    </button>
                  );
                })}
              </div>

              {visibleAdminItems.length > 0 && (
                <div className="space-y-1 pt-2 border-t border-black/8 dark:border-white/8">
                  <button
                    type="button"
                    aria-expanded={adminExpanded}
                    onClick={() => setAdminExpanded((prev) => !prev)}
                    className="w-full px-2 py-1.5 flex items-center justify-between text-[11px] font-semibold tracking-wider text-[#6D6557] dark:text-[#9E9583]"
                  >
                    <span>ADMINISTRACIÓN</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        adminExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {adminExpanded &&
                    visibleAdminItems.map((item) => {
                      const Icon = item.icon;
                      const active = isNavItemActive(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelect(item.id);
                            setMobileDrawerOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium ${
                            active
                              ? 'btn-primary font-semibold'
                              : 'text-[#181512] dark:text-[#EAE4D6] hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="w-4 h-4" />
                            <span>{item.label}</span>
                          </span>
                          {renderCount(item.id, active) || <ChevronRight className="w-4 h-4 opacity-40" />}
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
            <div className="pt-3 border-t border-black/8 dark:border-white/8 space-y-2">
              {renderThemeToggle()}
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onLockScreen();
                }}
                className="btn-tactile w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#161920] text-xs font-semibold text-[#5A5246] dark:text-[#D9D1C1]"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Bloquear</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
