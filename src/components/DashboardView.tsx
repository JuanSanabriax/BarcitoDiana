import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Beer,
  CheckCircle2,
  Landmark,
  Package,
  Recycle,
  TrendingUp,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppState, ModuleId } from '../types/domain';
import {
  buildChartSeries,
  computeDashboardMetrics,
  computePayrollMetrics,
  formatUSD,
} from '../utils/accounting';

interface DashboardViewProps {
  state: AppState;
  onNavigate: (module: ModuleId) => void;
}

export function DashboardView({ state, onNavigate }: DashboardViewProps) {
  const [chartGranularity, setChartGranularity] = useState<'dia' | 'semana' | 'mes'>('dia');

  const metrics = computeDashboardMetrics(state);
  const payrollMetrics = computePayrollMetrics(state);
  const series = buildChartSeries(state, chartGranularity);
  const activeCash = state.cashSessions.some((s) => s.status === 'abierta');
  const hasAnyChartData = series.some((d) => d.sales > 0 || d.expenses > 0 || d.profit !== 0);

  const occupiedTables = (state.tables || []).filter(
    (t) => t.status === 'ocupada' || t.status === 'por_cobrar' || t.items.length > 0,
  );
  const openTablesTotal = occupiedTables.reduce(
    (sum, t) => sum + t.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0),
    0,
  );

  const showOnboarding = state.products.length === 0 || state.sales.length === 0;
  const onboardingSteps = [
    {
      label: 'Configurar RUC y tarifa de IVA',
      done: Boolean(state.config.ruc?.trim()) || state.config.defaultTaxRate !== null,
      detail: 'Define datos fiscales del negocio',
      target: 'billing' as ModuleId,
      cta: 'Ir a SRI / IVA',
    },
    {
      label: 'Cargar tus primeros productos',
      done: state.products.length > 0,
      detail: `${state.products.length} producto(s) registrado(s)`,
      target: 'inventory' as ModuleId,
      cta: 'Ir a Stock',
    },
    {
      label: 'Abrir turno de caja',
      done: activeCash,
      detail: activeCash ? 'Caja abierta lista para cobrar' : 'Define el monto base inicial',
      target: 'cash' as ModuleId,
      cta: 'Ir a Caja',
    },
    {
      label: 'Registrar primera venta',
      done: state.sales.length > 0,
      detail: 'Mesas, barra o para llevar',
      target: 'pos' as ModuleId,
      cta: 'Ir a Mesas / POS',
    },
  ];
  const completedOnboarding = onboardingSteps.filter((s) => s.done).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
            Resumen Ejecutivo · {state.config.businessName}
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Control en tiempo real de mesas, caja física, transferencias bancarias, inventario y nómina
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('transfers')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#71717A]" />
            <span>Comprobantes</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] dark:bg-[#B45309] dark:hover:bg-[#9A3412] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Beer className="w-3.5 h-3.5" />
            <span>Abrir Mesas / POS</span>
          </button>
        </div>
      </div>

      {/* Onboarding Primeros Pasos when blank or starting */}
      {showOnboarding && (
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                Primeros pasos para iniciar tu negocio
              </h3>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Completa la puesta en marcha de {state.config.businessName}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
              {completedOnboarding} de {onboardingSteps.length} listos
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {onboardingSteps.map((step) => (
              <button
                key={step.label}
                type="button"
                onClick={() => onNavigate(step.target)}
                className="text-left p-3.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] hover:border-[#9A3412] transition-colors flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA]">
                    {step.label}
                  </span>
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      step.done
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-[#71717A]/40'
                    }`}
                  />
                </div>
                <div>
                  <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">{step.detail}</p>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9A3412] dark:text-[#D97706] mt-1.5">
                    {step.cta} <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">Ventas de hoy</p>
            <span className="text-[11px] font-medium text-[#9A3412] dark:text-[#D97706]">Hoy</span>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
            {formatUSD(metrics.salesTodayTotal)}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums">
            Ef: {formatUSD(metrics.salesTodayCash)} · Transf: {formatUSD(metrics.salesTodayTransfer)} · Fiado: {formatUSD(metrics.salesTodayFiado)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-2">
          <p className="text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
            Ganancia neta real
          </p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.netProfitToday >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {formatUSD(metrics.netProfitToday)}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums">
            Hoy · Mes acumulado: {formatUSD(metrics.netProfitMonth)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
              Efectivo en gaveta vs Banco
            </p>
            <span
              className={`text-[11px] font-medium ${
                activeCash
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-[#71717A] dark:text-[#A1A1AA]'
              }`}
            >
              {activeCash ? 'Caja abierta' : 'Cerrada'}
            </span>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
            {formatUSD(metrics.ownCashInDrawer)}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums">
            Banco/Transf: {formatUSD(metrics.bankTransfersNet)} · Custodia envases: {formatUSD(metrics.custodyCashInDrawer)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-2">
          <p className="text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
            Capital en inventario · {state.products.length} prod.
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
            {formatUSD(metrics.stockValue)}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums">
            Combos: {state.combos.length} · Stock bajo: {metrics.lowStockProducts.length}
          </p>
        </div>
      </div>

      {/* Secondary Operational Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="text-left bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 hover:border-[#9A3412] transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Mesas activas ahora</p>
            <p className="text-base font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA] mt-0.5">
              {occupiedTables.length} / {(state.tables || []).length} ({formatUSD(openTablesTotal)})
            </p>
          </div>
          <UtensilsCrossed className="w-4 h-4 text-[#9A3412] dark:text-[#D97706] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 hover:border-[#9A3412] transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Por cobrar (Fiados)</p>
            <p className="text-base font-semibold font-mono tabular-nums text-[#9A3412] dark:text-[#D97706] mt-0.5">
              {formatUSD(metrics.totalReceivables)}
            </p>
          </div>
          <Users className="w-4 h-4 text-[#71717A] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('suppliers')}
          className="text-left bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 hover:border-[#9A3412] transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Por pagar (Proveedores)</p>
            <p className="text-base font-semibold font-mono tabular-nums text-red-700 dark:text-red-400 mt-0.5">
              {formatUSD(metrics.totalPayables)}
            </p>
          </div>
          <Landmark className="w-4 h-4 text-[#71717A] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('employees')}
          className="text-left bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 hover:border-[#9A3412] transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Nómina mes · {payrollMetrics.activeEmployeesCount} emp.
            </p>
            <p className="text-base font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA] mt-0.5">
              {formatUSD(payrollMetrics.monthlyPayrollTotal)}
            </p>
          </div>
          <UserCheck className="w-4 h-4 text-[#71717A] shrink-0" />
        </button>
      </div>

      {/* Main Split: Recharts Chart + Operational Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
              <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                Ventas vs. Gastos vs. Ganancias
              </h3>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] rounded-md">
              {(['dia', 'semana', 'mes'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setChartGranularity(g)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    chartGranularity === g
                      ? 'bg-[#9A3412] text-white'
                      : 'text-[#71717A] hover:text-[#18181B] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {g === 'dia' ? 'Día' : g === 'semana' ? 'Semana' : 'Mes'}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full h-64">
            <ResponsiveContainer width="100%" height={240} minWidth={0}>
              <BarChart data={series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" opacity={0.45} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717A' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#71717A' }}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  formatter={(value: unknown) => formatUSD(Number(value) || 0)}
                  contentStyle={{
                    borderRadius: '6px',
                    borderColor: '#E7E5E4',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="sales" name="Ventas" fill="#9A3412" radius={[3, 3, 0, 0]} />
                <Bar dataKey="expenses" name="Gastos" fill="#71717A" radius={[3, 3, 0, 0]} />
                <Bar dataKey="profit" name="Ganancia" fill="#15803D" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {!hasAnyChartData && (
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] text-center">
              Registra ventas o gastos para visualizar la curva financiera.
            </p>
          )}
        </div>

        {/* Alerts Panel */}
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
              <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                Alertas Operativas
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#9A3412] dark:text-[#D97706] inline-flex items-center gap-1"
            >
              Ver todo <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-2.5 flex-1">
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="w-full text-left p-3 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] hover:border-[#9A3412] transition-colors space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-[#9A3412] dark:text-[#D97706]" />
                  Stock bajo mínimo
                </span>
                <span className="text-xs font-mono tabular-nums font-semibold text-[#9A3412] dark:text-[#D97706]">
                  {metrics.lowStockProducts.length}
                </span>
              </div>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] truncate">
                {metrics.lowStockProducts.length > 0
                  ? metrics.lowStockProducts.map((p) => p.name).join(', ')
                  : 'Sin alertas de inventario'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="w-full text-left p-3 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] hover:border-[#9A3412] transition-colors space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
                  Fiados vencidos
                </span>
                <span className="text-xs font-mono tabular-nums font-semibold text-red-700 dark:text-red-400">
                  {metrics.overdueCustomers.length}
                </span>
              </div>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] truncate">
                {metrics.overdueCustomers.length > 0
                  ? metrics.overdueCustomers
                      .map((c) => `${c.name} (${formatUSD(c.balance)})`)
                      .join(', ')
                  : 'Sin deudas vencidas de clientes'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="w-full text-left p-3 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] hover:border-[#9A3412] transition-colors space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
                  Pagos vencidos a proveedores
                </span>
                <span className="text-xs font-mono tabular-nums font-semibold text-red-700 dark:text-red-400">
                  {metrics.overduePurchasesCount}
                </span>
              </div>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] truncate">
                {metrics.overduePurchasesCount > 0
                  ? `${metrics.overduePurchasesCount} factura(s) vencida(s)`
                  : 'Sin facturas vencidas por pagar'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('containers')}
              className="w-full text-left p-3 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] hover:border-[#9A3412] transition-colors space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] flex items-center gap-1.5">
                  <Recycle className="w-3.5 h-3.5 text-[#9A3412] dark:text-[#D97706]" />
                  Envases pendientes
                </span>
                <span className="text-xs font-mono tabular-nums font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                  {metrics.pendingContainersCount}
                </span>
              </div>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Cascos y jabas prestados o pendientes
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
