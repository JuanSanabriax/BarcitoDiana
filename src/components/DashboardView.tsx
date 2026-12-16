import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Beer,
  Package,
  Recycle,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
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

  const maxVal = Math.max(
    10,
    ...series.flatMap((d) => [d.sales, d.expenses, Math.abs(d.profit)]),
  );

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

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Ventas de hoy */}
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

        {/* Ganancia Neta */}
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

        {/* Efectivo en caja */}
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-2">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Efectivo actual en caja
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50">
            {formatUSD(metrics.ownCashInDrawer + metrics.custodyCashInDrawer)}
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
            Propio {formatUSD(metrics.ownCashInDrawer)} · Custodia envases {formatUSD(metrics.custodyCashInDrawer)}
          </p>
        </div>

        {/* Cuentas & Stock */}
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-2">
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Cartera e Inventario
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

      {/* Main Split: Chart + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* Chart */}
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

          {/* SVG Bar Chart */}
          <div className="pt-2">
            <div className="grid gap-3 items-end h-56 border-b border-stone-200 dark:border-stone-800 pb-2" style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
              {series.map((bucket) => {
                const salesH = Math.round((bucket.sales / maxVal) * 100);
                const expH = Math.round((bucket.expenses / maxVal) * 100);
                const profH = Math.round((Math.max(0, bucket.profit) / maxVal) * 100);
                return (
                  <div key={bucket.label} className="h-full flex flex-col justify-end items-center gap-1.5 group">
                    <div className="w-full flex items-end justify-center gap-1 h-44">
                      <div
                        title={`Ventas: ${formatUSD(bucket.sales)}`}
                        style={{ height: `${Math.max(4, salesH)}%` }}
                        className="w-2.5 sm:w-3.5 rounded-t bg-amber-600 dark:bg-amber-500 transition-all"
                      />
                      <div
                        title={`Gastos: ${formatUSD(bucket.expenses)}`}
                        style={{ height: `${Math.max(4, expH)}%` }}
                        className="w-2.5 sm:w-3.5 rounded-t bg-stone-400 dark:bg-stone-600 transition-all"
                      />
                      <div
                        title={`Ganancia: ${formatUSD(bucket.profit)}`}
                        style={{ height: `${Math.max(4, profH)}%` }}
                        className="w-2.5 sm:w-3.5 rounded-t bg-green-600 dark:bg-green-500 transition-all"
                      />
                    </div>
                    <span className="text-[11px] text-stone-500 dark:text-stone-400 truncate max-w-full">
                      {bucket.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-5 pt-3 text-xs text-stone-600 dark:text-stone-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-600 dark:bg-amber-500" />
                Ventas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-stone-400 dark:bg-stone-600" />
                Gastos operativos
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-green-600 dark:bg-green-500" />
                Ganancia neta
              </span>
            </div>
          </div>
        </div>

        {/* Alerts Panel */}
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-base font-semibold font-display text-stone-900 dark:text-stone-50">
              Alertas Operativas
            </h3>
          </div>

          <div className="space-y-3 flex-1">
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
                  : 'Todos los productos con inventario suficiente'}
              </p>
            </button>

            {/* Overdue Debts */}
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
                  : 'Sin deudas vencidas al día de hoy'}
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
                Cascos y jabas prestados a clientes o pendientes con proveedores
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
