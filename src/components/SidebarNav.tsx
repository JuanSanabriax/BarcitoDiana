import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Beer,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  FileText,
  HardDrive,
  Layers,
  LayoutDashboard,
  Loader2,
  Lock,
  Menu,
  Moon,
  Package,
  Recycle,
  Receipt,
  Search,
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
  group: 'Operación' | 'Catálogo' | 'Gestión' | 'Finanzas' | 'Sistema';
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Resumen', shortLabel: 'Inicio', group: 'Operación', icon: LayoutDashboard },
  { id: 'pos', label: 'Mesas y POS', shortLabel: 'Mesas', group: 'Operación', icon: Beer },
  { id: 'cash', label: 'Caja y Turnos', shortLabel: 'Caja', group: 'Operación', icon: Wallet },
  { id: 'inventory', label: 'Inventario', shortLabel: 'Stock', group: 'Catálogo', icon: Package },
  { id: 'combos', label: 'Combos y Promos', shortLabel: 'Combos', group: 'Catálogo', icon: Layers },
  { id: 'containers', label: 'Envases', shortLabel: 'Envases', group: 'Catálogo', icon: Recycle },
  { id: 'suppliers', label: 'Proveedores', shortLabel: 'Prov.', group: 'Gestión', icon: Truck },
  { id: 'purchases', label: 'Compras y Gastos', shortLabel: 'Gastos', group: 'Gestión', icon: ShoppingBag },
  { id: 'employees', label: 'Empleados', shortLabel: 'Equipo', group: 'Gestión', icon: UserCheck },
  { id: 'customers', label: 'Clientes y Fiados', shortLabel: 'Fiados', group: 'Gestión', icon: Users },
  { id: 'reports', label: 'Contabilidad', shortLabel: 'Finanzas', group: 'Finanzas', icon: BarChart3 },
  { id: 'transfers', label: 'Transferencias', shortLabel: 'Bancos', group: 'Finanzas', icon: ArrowLeftRight },
  { id: 'billing', label: 'Facturación SRI', shortLabel: 'SRI', group: 'Finanzas', icon: FileText },
  { id: 'settings', label: 'Configuración', shortLabel: 'Ajustes', group: 'Sistema', icon: Settings },
];

const NAV_GROUPS: Array<NavItem['group']> = ['Operación', 'Catálogo', 'Gestión', 'Finanzas', 'Sistema'];
const MOBILE_PRIMARY_TABS: ModuleId[] = ['dashboard', 'pos', 'cash', 'inventory'];

export function SaveStatusBadge({ status }: { status: SaveStatus }) {
  const config: Record<
    SaveStatus,
    { label: string; shortLabel: string; className: string; icon: React.ReactNode }
  > = {
    guardado_local: {
      label: 'Guardado local',
      shortLabel: 'Local',
      className:
        'border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-[#52525B] dark:text-[#A1A1AA]',
      icon: <HardDrive className="w-3.5 h-3.5 text-[#9A3412] dark:text-[#D97706] shrink-0" />,
    },
    publicado_nube: {
      label: 'Sincronizado',
      shortLabel: 'Nube',
      className:
        'border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-[#18181B] dark:text-[#FAFAFA]',
      icon: <Cloud className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />,
    },
    guardando: {
      label: 'Sincronizando...',
      shortLabel: 'Sync',
      className:
        'border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-[#9A3412] dark:text-[#D97706]',
      icon: <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />,
    },
    error_conexion: {
      label: 'Error de red',
      shortLabel: 'Error',
      className:
        'border-red-200 dark:border-red-900 bg-white dark:bg-[#141416] text-red-700 dark:text-red-400',
      icon: <CloudOff className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0" />,
    },
  };

  const current = config[status];
  return (
    <span
      data-testid="save-status-indicator"
      title={current.label}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${current.className}`}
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
  businessName: string;
  logoMediaId?: string;
  darkMode: boolean;
  onToggleDark: () => void;
  pinEnabled: boolean;
  quickPinRolesEnabled?: boolean;
  activeStaffName: string;
  activeStaffRole: StaffSystemRole;
  onLockScreen: () => void;
  alertCount: number;
  openTablesCount: number;
  pendingTransfersCount: number;
  userEmail: string | null;
  saveStatus: SaveStatus;
  cashOpen: boolean;
  onOpenSearch?: () => void;
}

export function SidebarNav({
  activeModule,
  onSelect,
  businessName,
  logoMediaId,
  darkMode,
  onToggleDark,
  pinEnabled,
  quickPinRolesEnabled = false,
  activeStaffName,
  activeStaffRole,
  onLockScreen,
  alertCount,
  openTablesCount,
  pendingTransfersCount,
  userEmail,
  saveStatus,
  cashOpen,
  onOpenSearch,
}: SidebarNavProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const allowedModules = useMemo(
    () => new Set(getAllowedModulesForRole(activeStaffRole)),
    [activeStaffRole]
  );

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => allowedModules.has(item.id)),
    [allowedModules]
  );

  const showLockOrSwitch = pinEnabled || quickPinRolesEnabled;

  const renderCount = (id: ModuleId, active: boolean) => {
    let val = 0;
    if (id === 'pos') val = openTablesCount;
    else if (id === 'dashboard') val = alertCount;
    else if (id === 'transfers') val = pendingTransfersCount;
    if (val <= 0) return null;

    return (
      <span
        className={`text-[11px] font-mono tabular-nums font-medium ${
          active
            ? 'text-white/90'
            : id === 'dashboard'
            ? 'text-red-700 dark:text-red-400'
            : 'text-[#9A3412] dark:text-[#D97706]'
        }`}
      >
        {val}
      </span>
    );
  };

  return (
    <>
      {/* Desktop ERP Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 border-r border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] h-screen sticky top-0 transition-all duration-200 ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-60'
        }`}
      >
        <div className="px-3.5 py-3.5 border-b border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between gap-2">
          <BrandLogo
            logoMediaId={logoMediaId}
            businessName={businessName}
            subtitle={collapsed ? undefined : cashOpen ? 'Caja abierta' : 'Caja cerrada'}
            compact={collapsed}
          />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#71717A] hover:text-[#18181B] dark:hover:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] shrink-0"
          >
            {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Navegación principal">
          {NAV_GROUPS.map((group) => {
            const items = visibleNavItems.filter((n) => n.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="space-y-0.5">
                {!collapsed && (
                  <p className="px-2.5 pb-1 text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                    {group}
                  </p>
                )}
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={collapsed ? item.label : undefined}
                      onClick={() => onSelect(item.id)}
                      className={`w-full flex items-center ${
                        collapsed ? 'justify-center px-2' : 'justify-between px-2.5'
                      } gap-2.5 py-2 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#9A3412] text-white'
                          : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]'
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
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E7E5E4] dark:border-[#27272A] space-y-2">
          {!collapsed && (
            <div className="px-1.5 space-y-0.5">
              <p className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] truncate">
                {activeStaffName} · {activeStaffRole}
              </p>
              {userEmail && (
                <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate">
                  {userEmail}
                </p>
              )}
            </div>
          )}
          <div className={`flex items-center gap-1.5 ${collapsed ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="flex-1 w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] transition-colors whitespace-nowrap"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {!collapsed && <span>{darkMode ? 'Claro' : 'Oscuro'}</span>}
            </button>
            {showLockOrSwitch && (
              <button
                type="button"
                onClick={onLockScreen}
                title={quickPinRolesEnabled ? 'Cambiar operador o bloquear PIN' : 'Bloquear con PIN'}
                aria-label="Bloquear pantalla con PIN"
                className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-3 border-b border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] flex items-center justify-between gap-2">
        <BrandLogo logoMediaId={logoMediaId} businessName={businessName} size="sm" />
        <div className="flex items-center gap-1 shrink-0">
          <SaveStatusBadge status={saveStatus} />
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Buscar en el sistema"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <Search className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          {showLockOrSwitch && (
            <button
              type="button"
              onClick={onLockScreen}
              aria-label="Bloquear o cambiar PIN"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Abrir menú de módulos"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#18181B] dark:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navegación rápida móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white dark:bg-[#141416] border-t border-[#E7E5E4] dark:border-[#27272A] grid grid-cols-5 items-center"
      >
        {MOBILE_PRIMARY_TABS.filter((id) => allowedModules.has(id)).map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          const active = activeModule === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-[#9A3412] dark:text-[#D97706]' : 'text-[#71717A] dark:text-[#A1A1AA]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
            !MOBILE_PRIMARY_TABS.includes(activeModule)
              ? 'text-[#9A3412] dark:text-[#D97706]'
              : 'text-[#71717A] dark:text-[#A1A1AA]'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Más</span>
        </button>
      </nav>

      {/* Mobile Full Modules Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-76 max-w-full h-full bg-white dark:bg-[#141416] border-l border-[#E7E5E4] dark:border-[#27272A] p-4 flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#E7E5E4] dark:border-[#27272A]">
              <BrandLogo
                logoMediaId={logoMediaId}
                businessName={businessName}
                subtitle={`${activeStaffName} · ${activeStaffRole}`}
                size="sm"
              />
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#52525B] dark:text-[#A1A1AA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-3 space-y-4">
              {NAV_GROUPS.map((group) => {
                const items = visibleNavItems.filter((n) => n.group === group);
                if (items.length === 0) return null;
                return (
                  <div key={group} className="space-y-0.5">
                    <p className="px-2 pb-1 text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                      {group}
                    </p>
                    {items.map((item) => {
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
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium ${
                            active
                              ? 'bg-[#9A3412] text-white'
                              : 'text-[#18181B] dark:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]'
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
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
