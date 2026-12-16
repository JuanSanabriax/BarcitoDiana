import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Beer,
  CheckCircle2,
  Circle,
  FileText,
  Package,
  Recycle,
  Rocket,
  TrendingUp,
  Users,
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
  formatUSD,
} from '../utils/accounting';

interface DashboardViewProps {
  state: AppState;
  onNavigate: (module: ModuleId) => void;
}

export function DashboardView({ state, onNavigate }: DashboardViewProps) {
  const [chartGranularity, setChartGranularity] = useState<'dia' | 'semana' | 'mes'>('dia');

  const metrics = computeDashboardMetrics(state);
  const series = buildChartSeries(state, chartGranularity);
  const activeCash = state.cashSessions.some((s) => s.status === 'abierta');
  const hasAnyChartData = series.some((d) => d.sales > 0 || d.expenses > 0 || d.profit !== 0);

  const setupSteps = [
    {
      id: 'tax',
      done: state.config.defaultTaxRate !== null && Boolean(state.config.ruc.trim()),
      title: 'Configurar RUC y tarifa de IVA',
      desc:
        state.config.defaultTaxRate !== null
          ? `IVA general: ${Math.round(state.config.defaultTaxRate * 100)}%`
          : 'Define tu tarifa de IVA y datos fiscales del negocio',
      target: 'billing' as ModuleId,
      cta: 'Ir a SRI / IVA',
      icon: FileText,
    },
    {
      id: 'inventory',
      done: state.products.length > 0,
      title: 'Cargar tus primeros productos',
      desc:
        state.products.length > 0
          ? `${state.products.length} productos registrados`
          : 'Cervezas, licores, bebidas, presentaciones y envases',
      target: 'inventory' as ModuleId,
      cta: 'Ir a Stock',
      icon: Package,
    },
    {
      id: 'cash',
      done: state.cashSessions.length > 0,
      title: 'Abrir turno de caja',
      desc: activeCash
        ? 'Caja abierta y lista para registrar cobros'
        : 'Ingresa el monto base inicial para dar cambio',
      target: 'cash' as ModuleId,
      cta: 'Ir a Caja',
      icon: Wallet,
    },
    {
      id: 'sale',
      done: state.sales.length > 0,
      title: 'Registrar primera venta',
      desc:
        state.sales.length > 0
          ? `${state.sales.length} comprobantes emitidos`
          : 'Para llevar o consumo en mesa con control de envases',
      target: 'pos' as ModuleId,
      cta: 'Ir a POS',
      icon: Beer,
    },
  ];

  const pendingSteps = setupSteps.filter((s) => !s.done).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Resumen de {state.config.businessName}
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Pulso diario de ventas, caja, cuentas por cobrar y envases en custodia
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Beer className="w-4 h-4" />
          <span>Ir a Vender (POS)</span>
        </button>
      </div>

      {/* Primeros pasos onboarding card */}
      {pendingSteps > 0 && (
        <div
          data-testid="onboarding-card"
          className="bg-amber-50/80 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800/70 rounded-2xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Rocket className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h3 className="text-base font-bold font-display text-stone-900 dark:text-stone-50">
                Primeros pasos para iniciar tu negocio
              </h3>
            </div>
            <span className="text-xs font-mono font-semibold text-amber-800 dark:text-amber-300">
              {setupSteps.length - pendingSteps} de {setupSteps.length} listos
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {setupSteps.map((step) => {
              const Icon = step.icon;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => onNavigate(step.target)}
                  className="text-left p-3.5 rounded-xl bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 hover:border-amber-600 transition-colors flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Icon className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                      {step.done ? (
                        <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-stone-300 dark:text-stone-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      {step.title}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                      {step.desc}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                    {step.cta} <ArrowRight className="w-3 h-3" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-2">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Ventas de hoy
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50">
            {formatUSD(metrics.salesTodayTotal)}
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
            Cobradas {formatUSD(metrics.salesTodayCollected)} · Fiadas {formatUSD(metrics.salesTodayFiado)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-2">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Ganancia neta real
          </p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums ${
              metrics.netProfitToday >= 0
                ? 'text-green-700 dark:text-green-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {formatUSD(metrics.netProfitToday)}
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
            Hoy · Mes acumulado: {formatUSD(metrics.netProfitMonth)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Efectivo actual en caja
            </p>
            <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              {activeCash ? 'Abierta' : 'Cerrada'}
            </span>
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50">
            {formatUSD(metrics.ownCashInDrawer + metrics.custodyCashInDrawer)}
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
            Propio {formatUSD(metrics.ownCashInDrawer)} · Custodia envases {formatUSD(metrics.custodyCashInDrawer)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-2">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Valor invertido en stock
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50">
            {formatUSD(metrics.stockValue)}
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
            Por cobrar {formatUSD(metrics.totalReceivables)} · Por pagar {formatUSD(metrics.totalPayables)}
          </p>
        </div>
      </div>

      {/* Secondary Quick Financial Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-4 hover:border-amber-600/50 transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-stone-500 dark:text-stone-400">Dinero por cobrar (Fiados)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {formatUSD(metrics.totalReceivables)}
            </p>
          </div>
          <Users className="w-5 h-5 text-stone-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="text-left bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-4 hover:border-amber-600/50 transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-stone-500 dark:text-stone-400">Dinero por pagar (Proveedores)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
              {formatUSD(metrics.totalPayables)}
            </p>
          </div>
          <Wallet className="w-5 h-5 text-stone-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="text-left bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-4 hover:border-amber-600/50 transition-colors flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-stone-500 dark:text-stone-400">Mesas / Cuentas abiertas ahora</p>
            <p className="text-lg font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50">
              {state.openTabs.length} {state.openTabs.length === 1 ? 'cuenta' : 'cuentas'}
            </p>
          </div>
          <ArrowRight className="w-5 h-5 text-stone-400 shrink-0" />
        </button>
      </div>

      {/* Main Split: Recharts Chart + Operational Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* Recharts BarChart */}
        <div className="lg:col-span-2 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h3 className="text-base font-semibold font-display text-stone-900 dark:text-stone-50">
                Ventas vs. Gastos vs. Ganancias
              </h3>
            </div>
            <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl">
              {(['dia', 'semana', 'mes'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setChartGranularity(g)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
                    chartGranularity === g
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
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
                <CartesianGrid strokeDasharray="3 3" stroke="#d6d3d1" opacity={0.35} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#78716c' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#78716c' }}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  formatter={(value: unknown) => formatUSD(Number(value) || 0)}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#d6d3d1',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="sales" name="Ventas" fill="#d97706" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Gastos" fill="#78716c" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" name="Ganancia" fill="#16a34a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {!hasAnyChartData && (
            <p className="text-xs text-stone-500 dark:text-stone-400 text-center">
              Registra ventas o gastos para visualizar el movimiento en el gráfico.
            </p>
          )}
        </div>

        {/* Alerts Panel */}
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-base font-semibold font-display text-stone-900 dark:text-stone-50">
              Alertas Operativas
            </h3>
          </div>

          <div className="space-y-2.5 flex-1">
            {/* Low Stock */}
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="w-full text-left p-3 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  Stock bajo mínimo
                </span>
                <span className="text-xs font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                  {metrics.lowStockProducts.length}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {metrics.lowStockProducts.length > 0
                  ? metrics.lowStockProducts.map((p) => p.name).join(', ')
                  : 'Sin alertas de inventario'}
              </p>
            </button>

            {/* Overdue Debts (Customers) */}
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="w-full text-left p-3 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
                  Fiados vencidos
                </span>
                <span className="text-xs font-mono tabular-nums font-bold text-red-700 dark:text-red-400">
                  {metrics.overdueCustomers.length}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {metrics.overdueCustomers.length > 0
                  ? metrics.overdueCustomers
                      .map((c) => `${c.name} (${formatUSD(c.balance)})`)
                      .join(', ')
                  : 'Sin deudas vencidas de clientes'}
              </p>
            </button>

            {/* Overdue Payables (Suppliers) */}
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="w-full text-left p-3 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
                  Pagos vencidos a proveedores
                </span>
                <span className="text-xs font-mono tabular-nums font-bold text-red-700 dark:text-red-400">
                  {metrics.overduePurchasesCount}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {metrics.overduePurchasesCount > 0
                  ? `${metrics.overduePurchasesCount} factura(s) de compra vencida(s)`
                  : 'Sin facturas vencidas por pagar'}
              </p>
            </button>

            {/* Returnable Containers */}
            <button
              type="button"
              onClick={() => onNavigate('containers')}
              className="w-full text-left p-3 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                  <Recycle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  Envases pendientes
                </span>
                <span className="text-xs font-mono tabular-nums font-bold text-stone-900 dark:text-stone-100">
                  {metrics.pendingContainersCount}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Cascos y jabas prestados o pendientes con proveedores
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
