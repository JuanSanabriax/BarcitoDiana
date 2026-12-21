import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Beer,
  Download,
  Package,
  Recycle,
  TrendingUp,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import type { AppState, ModuleId } from '../types/domain';
import {
  buildChartSeries,
  buildCsvContent,
  computeAccountingReport,
  computeDashboardMetrics,
  computePayrollMetrics,
  formatUSD,
} from '../utils/accounting';
import { downloadTextFile } from '../services/storage';
import { ReportsView } from './ReportsView';

interface DashboardViewProps {
  state: AppState;
  onNavigate: (module: ModuleId) => void;
  onImportState?: (next: AppState) => void;
}

interface BarSeriesPoint {
  label: string;
  sales: number;
  expenses: number;
  profit: number;
}

function RevenueSvgChart({ data }: { data: BarSeriesPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(
    10,
    ...data.flatMap((d) => [d.sales, d.expenses, Math.max(0, d.profit)]),
  );
  const width = 680;
  const height = 230;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const slotW = data.length > 0 ? chartW / data.length : chartW;
  const barW = Math.min(18, Math.max(5, slotW * 0.22));
  const gap = 3;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs min-h-[20px]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#5A5246] dark:text-[#D9D1C1]">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#D6AC4F]" aria-hidden="true" />
            Ventas
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#5A5246] dark:text-[#D9D1C1]">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#7A756A]" aria-hidden="true" />
            Gastos
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#5A5246] dark:text-[#D9D1C1]">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
            Ganancia
          </span>
        </div>
        {activePoint ? (
          <div className="font-mono tabular-nums text-[11px] text-[#5A5246] dark:text-[#EAE4D6]">
            <strong>{activePoint.label}:</strong> Ventas {formatUSD(activePoint.sales)} · Gastos{' '}
            {formatUSD(activePoint.expenses)} · Ganancia {formatUSD(activePoint.profit)}
          </div>
        ) : (
          <span className="text-[11px] text-[#7A7263] dark:text-[#9E9583]">
            Toca una barra para ver el detalle
          </span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-56 min-w-[320px] select-none"
          role="img"
          aria-label="Gráfico de ventas, gastos y ganancia"
        >
          <defs>
            <linearGradient id="barGold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F0D281" />
              <stop offset="100%" stopColor="#B88827" />
            </linearGradient>
            <linearGradient id="barSlate" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9A9488" />
              <stop offset="100%" stopColor="#5D5952" />
            </linearGradient>
            <linearGradient id="barEmerald" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>

          {ticks.map((t) => {
            const y = padTop + chartH - t * chartH;
            const val = Math.round(maxVal * t);
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={t === 0 ? 0.25 : 0.1}
                  strokeDasharray={t === 0 ? undefined : '4 4'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="currentColor"
                  opacity="0.58"
                  className="font-mono"
                >
                  ${val}
                </text>
              </g>
            );
          })}

          {data.map((d, idx) => {
            const groupCenter = padLeft + slotW * idx + slotW / 2;
            const totalBarsW = barW * 3 + gap * 2;
            const startX = groupCenter - totalBarsW / 2;

            const hSales = (Math.max(0, d.sales) / maxVal) * chartH;
            const hExp = (Math.max(0, d.expenses) / maxVal) * chartH;
            const hProfit = (Math.max(0, d.profit) / maxVal) * chartH;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={`${d.label}_${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx(isHovered ? null : idx)}
                className="cursor-pointer"
              >
                {isHovered && (
                  <rect
                    x={padLeft + slotW * idx + 2}
                    y={padTop}
                    width={Math.max(8, slotW - 4)}
                    height={chartH}
                    rx={6}
                    fill="#C89F46"
                    opacity={0.08}
                  />
                )}
                <rect
                  x={startX}
                  y={padTop + chartH - hSales}
                  width={barW}
                  height={Math.max(d.sales > 0 ? 3 : 0, hSales)}
                  rx={3}
                  fill="url(#barGold)"
                />
                <rect
                  x={startX + barW + gap}
                  y={padTop + chartH - hExp}
                  width={barW}
                  height={Math.max(d.expenses > 0 ? 3 : 0, hExp)}
                  rx={3}
                  fill="url(#barSlate)"
                />
                <rect
                  x={startX + (barW + gap) * 2}
                  y={padTop + chartH - hProfit}
                  width={barW}
                  height={Math.max(d.profit > 0 ? 3 : 0, hProfit)}
                  rx={3}
                  fill="url(#barEmerald)"
                />
                <text
                  x={groupCenter}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                  opacity={isHovered ? 1 : 0.68}
                  fontWeight={isHovered ? 700 : 500}
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function PaymentBreakdownSvg({
  cash,
  transfer,
  fiado,
}: {
  cash: number;
  transfer: number;
  fiado: number;
}) {
  const total = Math.max(0.01, cash + transfer + fiado);
  const items = [
    { label: 'Efectivo', amount: cash, pct: (cash / total) * 100, color: '#D6AC4F' },
    { label: 'Transferencia', amount: transfer, pct: (transfer / total) * 100, color: '#34D399' },
    { label: 'Fiado', amount: fiado, pct: (fiado / total) * 100, color: '#E07A5F' },
  ];
  const hasData = cash + transfer + fiado > 0;

  return (
    <div className="space-y-3">
      <svg
        viewBox="0 0 360 18"
        className="w-full h-4 rounded-full overflow-hidden"
        role="img"
        aria-label="Cómo pagaron tus clientes"
      >
        <rect x="0" y="0" width="360" height="18" rx="9" fill="currentColor" opacity="0.1" />
        {hasData &&
          (() => {
            let offset = 0;
            return items.map((it) => {
              const w = (it.amount / total) * 360;
              const node = (
                <rect
                  key={it.label}
                  x={offset}
                  y="0"
                  width={Math.max(0, w)}
                  height="18"
                  fill={it.color}
                />
              );
              offset += w;
              return node;
            });
          })()}
      </svg>
      <div className="grid grid-cols-3 gap-2 text-xs">
        {items.map((it) => (
          <div key={it.label} className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[#6D6557] dark:text-[#ACA391]">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: it.color }}
                aria-hidden="true"
              />
              <span className="truncate">{it.label}</span>
            </div>
            <p className="font-mono tabular-nums font-bold text-[#181512] dark:text-[#F6F2E8]">
              {formatUSD(it.amount)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardView({ state, onNavigate, onImportState }: DashboardViewProps) {
  const [sectionTab, setSectionTab] = useState<'resumen' | 'detalle'>('resumen');
  const [kpiRange, setKpiRange] = useState<'hoy' | 'semana' | 'mes'>('hoy');
  const [chartGranularity, setChartGranularity] = useState<'dia' | 'semana' | 'mes'>('dia');

  const metrics = computeDashboardMetrics(state);
  const periodReport = computeAccountingReport(state, kpiRange);
  const payrollMetrics = computePayrollMetrics(state);
  const series = buildChartSeries(state, chartGranularity);
  const activeCash = state.cashSessions.some((s) => s.status === 'abierta');
  const hasAnyChartData = series.some((d) => d.sales > 0 || d.expenses > 0 || d.profit !== 0);
  const rangeLabel =
    kpiRange === 'hoy' ? 'Hoy' : kpiRange === 'semana' ? 'Esta semana' : 'Este mes';

  const paymentTotals = useMemo(() => {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startMs =
      kpiRange === 'hoy'
        ? startOfDay
        : kpiRange === 'semana'
          ? startOfDay - 6 * 86400000
          : new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    let cash = 0;
    let transfer = 0;
    let fiado = 0;
    for (const s of state.sales) {
      if (s.status === 'anulada') continue;
      if (new Date(s.createdAt).getTime() < startMs) continue;
      cash += s.cashPaid || 0;
      transfer += s.transferPaid || 0;
      fiado += s.fiadoAmount || 0;
    }
    return { cash, transfer, fiado };
  }, [state.sales, kpiRange]);

  const occupiedTables = (state.tables || []).filter(
    (t) => t.status === 'ocupada' || t.status === 'por_cobrar' || t.items.length > 0,
  );
  const openTablesTotal = occupiedTables.reduce(
    (sum, t) => sum + t.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0),
    0,
  );

  const handleDownloadExcelCsv = () => {
    const csv = buildCsvContent(
      ['Periodo', 'Concepto', 'ValorUSD'],
      [
        [rangeLabel, 'Total vendido', periodReport.totalSales],
        [rangeLabel, 'Efectivo', paymentTotals.cash],
        [rangeLabel, 'Transferencias', paymentTotals.transfer],
        [rangeLabel, 'Fiado', paymentTotals.fiado],
        [rangeLabel, 'Costo de productos', periodReport.cogs],
        [rangeLabel, 'Gastos del bar', periodReport.pureOperatingExpenses],
        [rangeLabel, 'Pagos a empleados', periodReport.payrollExpenses],
        [rangeLabel, 'Mermas y roturas', periodReport.wasteLoss],
        [rangeLabel, 'Ganancia neta real', periodReport.netProfit],
      ],
    );
    downloadTextFile(`barcito_diana_ganancias_${kpiRange}.csv`, csv, 'text/csv;charset=utf-8');
  };

  if (sectionTab === 'detalle') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="surface-inset inline-flex items-center gap-1 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setSectionTab('resumen')}
              className="btn-tactile px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#5A5246] dark:text-[#ACA391] shadow-none"
            >
              Resumen y gráficos
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('detalle')}
              className="btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold"
            >
              Detalle y respaldos
            </button>
          </div>
        </div>
        <ReportsView state={state} onImportState={onImportState || (() => undefined)} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Range Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="surface-inset inline-flex items-center gap-1 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setSectionTab('resumen')}
              className="btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold"
            >
              Resumen y gráficos
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('detalle')}
              className="btn-tactile px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#5A5246] dark:text-[#ACA391] shadow-none"
            >
              Detalle y respaldos
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="surface-inset inline-flex items-center gap-0.5 p-1 rounded-xl">
            {(
              [
                { id: 'hoy', label: 'Hoy' },
                { id: 'semana', label: 'Esta semana' },
                { id: 'mes', label: 'Este mes' },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setKpiRange(r.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
                  kpiRange === r.id
                    ? 'btn-primary'
                    : 'text-[#6D6557] dark:text-[#ACA391] hover:text-[#181512] dark:hover:text-[#F6F2E8]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadExcelCsv}
            className="btn-tactile surface-card inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#181512] dark:text-[#F6F2E8] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#8A5E14] dark:text-[#F1D99A]" />
            <span>Descargar Excel (CSV)</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap"
          >
            <Beer className="w-3.5 h-3.5" />
            <span>Ir a Vender</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card rounded-2xl p-5 space-y-2">
          <p className="text-xs font-medium text-[#6D6557] dark:text-[#ACA391]">
            Total vendido · {rangeLabel}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#8A5E14] dark:text-[#F1D99A]">
            {formatUSD(periodReport.totalSales)}
          </p>
          <p className="text-[11px] text-[#6D6557] dark:text-[#ACA391] font-mono tabular-nums">
            Cobrado {formatUSD(periodReport.collectedSales)} · Fiado {formatUSD(periodReport.fiadoSales)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2 border-[#C89F46]/35">
          <p className="text-xs font-medium text-[#6D6557] dark:text-[#ACA391]">
            Ganancia neta real · {rangeLabel}
          </p>
          <p
            className={`text-3xl font-bold font-mono tabular-nums ${
              periodReport.netProfit >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {formatUSD(periodReport.netProfit)}
          </p>
          <p className="text-[11px] text-[#6D6557] dark:text-[#ACA391] font-mono tabular-nums leading-snug">
            Costo de productos {formatUSD(periodReport.cogs)} · Gastos y mermas{' '}
            {formatUSD(
              periodReport.pureOperatingExpenses +
                periodReport.payrollExpenses +
                periodReport.wasteLoss,
            )}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <p className="text-xs font-medium text-[#6D6557] dark:text-[#ACA391]">
            Dinero en caja · {activeCash ? 'Abierta' : 'Cerrada'}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#181512] dark:text-[#F6F2E8]">
            {formatUSD(metrics.ownCashInDrawer)}
          </p>
          <p className="text-[11px] text-[#6D6557] dark:text-[#ACA391] font-mono tabular-nums">
            Transferencias {formatUSD(metrics.bankTransfersNet)} · Envases {formatUSD(metrics.custodyCashInDrawer)}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2">
          <p className="text-xs font-medium text-[#6D6557] dark:text-[#ACA391]">
            Mercadería en stock · {state.products.length} productos
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#181512] dark:text-[#F6F2E8]">
            {formatUSD(metrics.stockValue)}
          </p>
          <p className="text-[11px] text-[#6D6557] dark:text-[#ACA391] font-mono tabular-nums">
            Por acabarse: {metrics.lowStockProducts.length} · Combos: {state.combos.length}
          </p>
        </div>
      </div>

      {/* Main Split: SVG Charts + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        <div className="lg:col-span-2 surface-card rounded-2xl p-5 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#8A5E14] dark:text-[#F1D99A]" />
              <h2 className="text-sm font-semibold font-display text-[#181512] dark:text-[#F6F2E8]">
                Ventas, gastos y ganancia
              </h2>
            </div>
            <div className="surface-inset flex items-center gap-1 p-1 rounded-xl">
              {(['dia', 'semana', 'mes'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setChartGranularity(g)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                    chartGranularity === g
                      ? 'btn-primary'
                      : 'text-[#6D6557] dark:text-[#ACA391] hover:text-[#181512] dark:hover:text-[#F6F2E8]'
                  }`}
                >
                  {g === 'dia' ? 'Día' : g === 'semana' ? 'Semana' : 'Mes'}
                </button>
              ))}
            </div>
          </div>

          <RevenueSvgChart data={series} />

          {!hasAnyChartData && (
            <p className="text-xs text-[#7A7263] dark:text-[#9E9583] text-center">
              Cuando cobres tus primeras ventas verás el movimiento aquí.
            </p>
          )}

          <div className="pt-4 border-t border-black/8 dark:border-white/8 space-y-2.5">
            <p className="text-xs font-semibold text-[#181512] dark:text-[#F6F2E8]">
              Cómo te pagaron ({rangeLabel})
            </p>
            <PaymentBreakdownSvg
              cash={paymentTotals.cash}
              transfer={paymentTotals.transfer}
              fiado={paymentTotals.fiado}
            />
          </div>
        </div>

        {/* Alerts & Quick Links */}
        <div className="surface-card rounded-2xl p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#8A5E14] dark:text-[#F1D99A]" />
              <h2 className="text-sm font-semibold font-display text-[#181512] dark:text-[#F6F2E8]">
                Por revisar hoy
              </h2>
            </div>
          </div>

          <div className="space-y-2.5 flex-1">
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="btn-tactile w-full text-left p-3 rounded-xl bg-white/80 dark:bg-[#0F1116] border border-black/8 dark:border-white/8 hover:border-[#C89F46]/45 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-[#8A5E14] dark:text-[#F1D99A]" />
                  Por acabarse en stock
                </span>
                <span className="text-xs font-mono tabular-nums font-bold text-[#8A5E14] dark:text-[#F1D99A]">
                  {metrics.lowStockProducts.length}
                </span>
              </div>
              <p className="text-xs text-[#6D6557] dark:text-[#ACA391] truncate">
                {metrics.lowStockProducts.length > 0
                  ? metrics.lowStockProducts.map((p) => p.name).join(', ')
                  : 'Todo el stock está bien'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="btn-tactile w-full text-left p-3 rounded-xl bg-white/80 dark:bg-[#0F1116] border border-black/8 dark:border-white/8 hover:border-[#C89F46]/45 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  Clientes que deben
                </span>
                <span className="text-xs font-mono tabular-nums font-bold text-red-600 dark:text-red-400">
                  {formatUSD(metrics.totalReceivables)}
                </span>
              </div>
              <p className="text-xs text-[#6D6557] dark:text-[#ACA391] truncate">
                {metrics.overdueCustomers.length > 0
                  ? `${metrics.overdueCustomers.length} con fecha vencida`
                  : 'Sin fiados vencidos'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="btn-tactile w-full text-left p-3 rounded-xl bg-white/80 dark:bg-[#0F1116] border border-black/8 dark:border-white/8 hover:border-[#C89F46]/45 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <UtensilsCrossed className="w-3.5 h-3.5 text-[#8A5E14] dark:text-[#F1D99A]" />
                  Mesas ocupadas
                </span>
                <span className="text-xs font-mono tabular-nums font-bold">
                  {occupiedTables.length} / {(state.tables || []).length}
                </span>
              </div>
              <p className="text-xs text-[#6D6557] dark:text-[#ACA391]">
                Consumo abierto: {formatUSD(openTablesTotal)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('transfers')}
              className="btn-tactile w-full text-left p-3 rounded-xl bg-white/80 dark:bg-[#0F1116] border border-black/8 dark:border-white/8 hover:border-[#C89F46]/45 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Comprobantes de transferencia
                </span>
                <ArrowRight className="w-3.5 h-3.5 opacity-60" />
              </div>
              <p className="text-xs text-[#6D6557] dark:text-[#ACA391]">
                Revisa fotos y capturas del banco
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('employees')}
              className="btn-tactile w-full text-left p-3 rounded-xl bg-white/80 dark:bg-[#0F1116] border border-black/8 dark:border-white/8 hover:border-[#C89F46]/45 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#8A5E14] dark:text-[#F1D99A]" />
                  Pagos a empleados
                </span>
                <span className="text-xs font-mono tabular-nums font-bold">
                  {formatUSD(payrollMetrics.monthlyPayrollTotal)}
                </span>
              </div>
              <p className="text-xs text-[#6D6557] dark:text-[#ACA391]">
                {payrollMetrics.activeEmployeesCount} empleado(s) activo(s)
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('containers')}
              className="btn-tactile w-full text-left p-3 rounded-xl bg-white/80 dark:bg-[#0F1116] border border-black/8 dark:border-white/8 hover:border-[#C89F46]/45 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Recycle className="w-3.5 h-3.5 text-[#8A5E14] dark:text-[#F1D99A]" />
                  Envases prestados
                </span>
                <span className="text-xs font-mono tabular-nums font-bold">
                  {metrics.pendingContainersCount}
                </span>
              </div>
              <p className="text-xs text-[#6D6557] dark:text-[#ACA391]">
                Cascos y jabas pendientes por devolver
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="btn-tactile w-full text-left p-3 rounded-xl bg-white/80 dark:bg-[#0F1116] border border-black/8 dark:border-white/8 hover:border-[#C89F46]/45 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  Por pagar a proveedores
                </span>
                <span className="text-xs font-mono tabular-nums font-bold text-red-600 dark:text-red-400">
                  {formatUSD(metrics.totalPayables)}
                </span>
              </div>
              <p className="text-xs text-[#6D6557] dark:text-[#ACA391]">
                {metrics.overduePurchasesCount > 0
                  ? `${metrics.overduePurchasesCount} factura(s) vencida(s)`
                  : 'Todo al día'}
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
