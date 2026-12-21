import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  History,
  TrendingUp,
  Upload,
} from 'lucide-react';
import type { AppState, ProductCategory } from '../types/domain';
import {
  buildCsvContent,
  computeAccountingReport,
  formatDateShort,
  formatDateTime,
  formatUSD,
} from '../utils/accounting';
import { downloadTextFile, normalizeState } from '../services/storage';
import { DataTableShell, type TableColumn } from './DataTableShell';

interface ReportsViewProps {
  state: AppState;
  onImportState: (next: AppState) => void;
}

type ProductRankRow = ReturnType<typeof computeAccountingReport>['topProducts'][number];

export function ReportsView({ state, onImportState }: ReportsViewProps) {
  const [range, setRange] = useState<'hoy' | 'semana' | 'mes' | 'todo'>('mes');
  const [rankSort, setRankSort] = useState<'revenue' | 'profit' | 'units'>('revenue');
  const [rankCatFilter, setRankCatFilter] = useState<'all' | ProductCategory | 'combo'>('all');
  const [rankModeFilter, setRankModeFilter] = useState<'all' | 'llevar' | 'local'>('all');
  const [rankSearch, setRankSearch] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const report = computeAccountingReport(state, range);

  const sortedRanking = useMemo(() => {
    const q = rankSearch.trim().toLowerCase();
    const filtered = report.topProducts.filter((row) => {
      if (rankCatFilter !== 'all' && row.category !== rankCatFilter) return false;
      if (rankModeFilter === 'llevar' && row.takeawayRevenue <= 0) return false;
      if (rankModeFilter === 'local' && row.localRevenue <= 0) return false;
      if (q && !row.name.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (rankSort === 'profit') return b.profit - a.profit;
      if (rankSort === 'units') return b.unitsSold - a.unitsSold;
      if (rankModeFilter === 'llevar') return b.takeawayRevenue - a.takeawayRevenue;
      if (rankModeFilter === 'local') return b.localRevenue - a.localRevenue;
      return b.revenue - a.revenue;
    });
  }, [report.topProducts, rankCatFilter, rankModeFilter, rankSort, rankSearch]);

  const exportSalesCsv = () => {
    const csv = buildCsvContent(
      [
        'Comprobante',
        'Fecha',
        'Modalidad',
        'Cliente',
        'Subtotal',
        'IVA',
        'Total',
        'Costo',
        'Efectivo',
        'Transferencia',
        'Banco',
        'Referencia',
        'Tarjeta',
        'Fiado',
        'DepositoEnvases',
        'Estado',
      ],
      state.sales.map((s) => [
        s.invoiceSequential,
        formatDateShort(s.createdAt),
        s.mode,
        s.customerName,
        s.subtotal,
        s.taxTotal,
        s.total,
        s.totalCost,
        s.cashPaid,
        s.transferPaid,
        s.bankName || '',
        s.transferRef || '',
        s.cardPaid,
        s.fiadoAmount,
        s.containerDepositAmount,
        s.status,
      ]),
    );
    downloadTextFile('barcito_diana_ventas.csv', csv, 'text/csv;charset=utf-8');
  };

  const exportInventoryCsv = () => {
    const csv = buildCsvContent(
      [
        'SKU',
        'Nombre',
        'Marca',
        'Categoria',
        'CostoUnitario',
        'PrecioLlevar',
        'PrecioLocal',
        'IVA',
        'StockUnidades',
        'StockMinimo',
      ],
      state.products.map((p) => [
        p.sku,
        p.name,
        p.brand,
        p.category,
        p.unitCost,
        p.priceTakeaway,
        p.priceLocal,
        p.taxRate,
        p.stockUnits,
        p.minStockUnits,
      ]),
    );
    downloadTextFile('barcito_diana_inventario.csv', csv, 'text/csv;charset=utf-8');
  };

  const exportFiadosCsv = () => {
    const csv = buildCsvContent(
      ['Nombre', 'TipoID', 'NumeroID', 'Telefono', 'Correo', 'LimiteCredito', 'SaldoPendiente'],
      state.customers.map((c) => [
        c.name,
        c.idType,
        c.idNumber,
        c.phone,
        c.email,
        c.creditLimit,
        c.balance,
      ]),
    );
    downloadTextFile('barcito_diana_fiados_clientes.csv', csv, 'text/csv;charset=utf-8');
  };

  const exportSuppliersCsv = () => {
    const csv = buildCsvContent(
      ['Proveedor', 'RUC', 'Telefono', 'SaldoPorPagar'],
      state.suppliers.map((s) => [s.name, s.ruc, s.phone, s.balance]),
    );
    downloadTextFile('barcito_diana_proveedores.csv', csv, 'text/csv;charset=utf-8');
  };

  const exportPayrollCsv = () => {
    const csv = buildCsvContent(
      ['Fecha', 'Empleado', 'Tipo', 'Concepto', 'Periodo', 'Metodo', 'Banco', 'Referencia', 'Monto'],
      (state.payrollPayments || []).map((p) => [
        p.date,
        p.employeeName,
        p.type,
        p.concept,
        p.periodLabel,
        p.method,
        p.bankName || '',
        p.transferRef || '',
        p.amount,
      ]),
    );
    downloadTextFile('barcito_diana_nomina.csv', csv, 'text/csv;charset=utf-8');
  };

  const exportCashMovementsCsv = () => {
    const csv = buildCsvContent(
      [
        'FechaHora',
        'Direccion',
        'Origen',
        'Metodo',
        'Banco',
        'Referencia',
        'Monto',
        'CustodiaEnvase',
        'Descripcion',
      ],
      state.cashMovements.map((m) => [
        formatDateTime(m.createdAt),
        m.direction,
        m.origin,
        m.method,
        m.bankName || '',
        m.transferRef || '',
        m.amount,
        m.isCustodyDeposit ? 'SI' : 'NO',
        m.description,
      ]),
    );
    downloadTextFile('barcito_diana_movimientos_caja.csv', csv, 'text/csv;charset=utf-8');
  };

  const exportAccountingCsv = () => {
    const csv = buildCsvContent(
      ['Periodo', 'Concepto', 'ValorUSD'],
      [
        [range, 'Ventas Totales', report.totalSales],
        [range, 'Costo de productos vendidos', report.cogs],
        [range, 'Ganancia Bruta', report.grossProfit],
        [range, 'Gastos Operativos', report.pureOperatingExpenses],
        [range, 'Pagos a Empleados', report.payrollExpenses],
        [range, 'Mermas y Roturas', report.wasteLoss],
        [range, 'Ganancia Neta Real', report.netProfit],
        [range, 'Dinero Propio Disponible', report.realCashAvailable],
        [range, 'Garantias Envases en Custodia', report.custodyCashTotal],
        [range, 'Por Cobrar (Fiados)', report.totalReceivables],
        [range, 'Por Pagar (Proveedores)', report.totalPayables],
        [range, 'Inversion de Capital', report.capitalInvested],
      ],
    );
    downloadTextFile(`barcito_diana_contabilidad_${range}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const exportJsonBackup = () => {
    downloadTextFile(
      `barcito_diana_respaldo_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(state, null, 2),
      'application/json',
    );
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<AppState>;
        if (!parsed || typeof parsed !== 'object' || !parsed.config || !Array.isArray(parsed.products)) {
          setImportMsg('El archivo JSON no corresponde a un respaldo válido del sistema.');
          return;
        }
        onImportState(normalizeState(parsed));
        setImportMsg('Respaldo restaurado y validado correctamente.');
      } catch {
        setImportMsg('Error al leer el archivo JSON.');
      }
    };
    reader.readAsText(file);
  };

  const rankingColumns: TableColumn<ProductRankRow>[] = [
    {
      key: 'producto',
      header: 'Producto',
      sortValue: (r) => r.name,
      render: (r) => (
        <span className="font-semibold text-[#18181B] dark:text-[#FAFAFA]">
          {r.name}{' '}
          <span className="font-normal text-[#71717A] capitalize">· {r.category}</span>
        </span>
      ),
    },
    {
      key: 'unidades',
      header: 'Unidades',
      align: 'right',
      sortValue: (r) => r.unitsSold,
      render: (r) => <span className="font-mono tabular-nums">{r.unitsSold}</span>,
    },
    {
      key: 'llevar',
      header: 'Para Llevar',
      align: 'right',
      sortValue: (r) => r.takeawayRevenue,
      render: (r) => <span className="font-mono tabular-nums">{formatUSD(r.takeawayRevenue)}</span>,
    },
    {
      key: 'local',
      header: 'En Local',
      align: 'right',
      sortValue: (r) => r.localRevenue,
      render: (r) => <span className="font-mono tabular-nums">{formatUSD(r.localRevenue)}</span>,
    },
    {
      key: 'total',
      header: 'Venta Total',
      align: 'right',
      sortValue: (r) => r.revenue,
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold">{formatUSD(r.revenue)}</span>
      ),
    },
    {
      key: 'ganancia',
      header: 'Ganancia',
      align: 'right',
      sortValue: (r) => r.profit,
      render: (r) => (
        <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
          {formatUSD(r.profit)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display tracking-tight text-[#18181B] dark:text-[#FAFAFA]">
            Contabilidad Simple, Reportes y Auditoría
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Rentabilidad real (incluyendo nómina y gastos), flujo de caja disponible, exportaciones y bitácora de cambios
          </p>
        </div>

        <div className="surface-card inline-flex items-center gap-1 p-1 rounded-xl">
          {(
            [
              { id: 'hoy', label: 'Hoy' },
              { id: 'semana', label: 'Esta Semana' },
              { id: 'mes', label: 'Este Mes' },
              { id: 'todo', label: 'Histórico' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
                range === r.id
                  ? 'btn-primary'
                  : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#F5D77F]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* P&L vs Cash Flow Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-card rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#F5D77F]">
            Estado de Rentabilidad (Ganancia Neta Real)
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-black/10 dark:border-white/10">
              <span>Ventas Totales (Contado + Fiado)</span>
              <span className="font-mono tabular-nums font-semibold">
                {formatUSD(report.totalSales)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-black/10 dark:border-white/10 text-[#52525B] dark:text-[#A1A1AA]">
              <span>(-) Costo de productos</span>
              <span className="font-mono tabular-nums">-{formatUSD(report.cogs)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-black/10 dark:border-white/10 font-semibold">
              <span>(=) Ganancia Bruta</span>
              <span className="font-mono tabular-nums">{formatUSD(report.grossProfit)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-black/10 dark:border-white/10 text-[#52525B] dark:text-[#A1A1AA]">
              <span>(-) Gastos Operativos</span>
              <span className="font-mono tabular-nums">-{formatUSD(report.pureOperatingExpenses)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-black/10 dark:border-white/10 text-[#52525B] dark:text-[#A1A1AA]">
              <span>(-) Pagos a Empleados</span>
              <span className="font-mono tabular-nums">-{formatUSD(report.payrollExpenses)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-black/10 dark:border-white/10 text-[#52525B] dark:text-[#A1A1AA]">
              <span>(-) Mermas y Roturas</span>
              <span className="font-mono tabular-nums">-{formatUSD(report.wasteLoss)}</span>
            </div>
            <div className="flex justify-between pt-2 text-sm font-bold">
              <span>(=) GANANCIA NETA REAL</span>
              <span
                className={`font-mono tabular-nums ${
                  report.netProfit >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {formatUSD(report.netProfit)}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
              Flujo de Caja Real vs. Ganancia Contable
            </h3>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Muestra el dinero realmente disponible descontando fiados sin cobrar y separando garantías de envases.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                <p className="text-[11px] text-[#71717A]">Dinero propio (Caja + Banco)</p>
                <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatUSD(report.realCashAvailable)}
                </p>
              </div>
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                <p className="text-[11px] text-[#71717A]">Garantías envases (custodia)</p>
                <p className="text-base font-bold font-mono tabular-nums text-[#9A3412] dark:text-[#D97706] mt-0.5">
                  {formatUSD(report.custodyCashTotal)}
                </p>
              </div>
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                <p className="text-[11px] text-[#71717A]">Fiados por cobrar (en calle)</p>
                <p className="text-base font-bold font-mono tabular-nums mt-0.5">
                  {formatUSD(report.totalReceivables)}
                </p>
              </div>
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                <p className="text-[11px] text-[#71717A]">Deuda con proveedores</p>
                <p className="text-base font-bold font-mono tabular-nums text-red-700 dark:text-red-400 mt-0.5">
                  {formatUSD(report.totalPayables)}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold font-display flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
                <span>Recuperación de Inversión de Capital</span>
              </h3>
              <span className="font-mono tabular-nums text-xs font-semibold text-[#9A3412] dark:text-[#D97706]">
                {report.recoveryPercent}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#E7E5E4] dark:bg-[#27272A] overflow-hidden">
              <div
                style={{ width: `${Math.min(100, report.recoveryPercent)}%` }}
                className="h-full bg-[#9A3412] dark:bg-[#B45309] rounded-full"
              />
            </div>
            <p className="text-[11px] text-[#71717A] font-mono tabular-nums">
              Capital invertido en equipos/mejoras: {formatUSD(report.capitalInvested)}
            </p>
          </div>
        </div>
      </div>

      {/* Product Rankings */}
      <DataTableShell
        rows={sortedRanking}
        columns={rankingColumns}
        rowKey={(r) => r.productId}
        searchQuery={rankSearch}
        onSearchChange={setRankSearch}
        searchPlaceholder="Buscar producto en ranking..."
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={rankCatFilter}
              onChange={(e) => setRankCatFilter(e.target.value)}
              aria-label="Filtrar ranking por categoría"
              className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
            >
              <option value="all">Todas las categorías</option>
              {(state.categories || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="combo">Combos</option>
            </select>

            <select
              value={rankModeFilter}
              onChange={(e) =>
                setRankModeFilter(e.target.value as 'all' | 'llevar' | 'local')
              }
              aria-label="Filtrar ranking por modalidad"
              className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
            >
              <option value="all">Todas las modalidades</option>
              <option value="llevar">Solo Para llevar</option>
              <option value="local">Solo En local</option>
            </select>
          </div>
        }
        toolbarRight={
          <div className="inline-flex items-center gap-1 p-0.5 bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] rounded-md">
            {[
              { id: 'revenue', label: 'Mayor Ingreso' },
              { id: 'profit', label: 'Más Rentables' },
              { id: 'units', label: 'Más Vendidos' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setRankSort(s.id as 'revenue' | 'profit' | 'units')}
                className={`px-2.5 py-1 text-xs font-medium rounded ${
                  rankSort === s.id
                    ? 'bg-[#9A3412] text-white'
                    : 'text-[#52525B] dark:text-[#A1A1AA]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        }
        emptyTitle="No hay ventas registradas en este periodo o filtro"
        emptyDescription="Completa ventas en Mesas y POS para ver el ranking por rentabilidad y modalidad."
      />

      {/* Exports & JSON Backup */}
      <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4">
        <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
          Exportación Excel / CSV y Respaldo Completo
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportSalesCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Ventas (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportInventoryCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Inventario (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportCashMovementsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Movimientos de Caja (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportPayrollCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Nómina Empleados (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportFiadosCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Fiados Clientes (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportSuppliersCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Proveedores (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportAccountingCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Reporte Contable (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportJsonBackup}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#18181B] dark:bg-[#FAFAFA] text-white dark:text-[#18181B] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar Respaldo JSON</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#9A3412] text-[#9A3412] dark:text-[#D97706] text-xs font-medium cursor-pointer hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]">
            <Upload className="w-3.5 h-3.5" />
            <span>Importar Respaldo JSON</span>
            <input type="file" accept=".json" onChange={handleImportJson} className="sr-only" />
          </label>
        </div>
        {importMsg && <p className="text-xs text-[#9A3412] dark:text-[#D97706]">{importMsg}</p>}
      </div>

      {/* Audit Log Section */}
      <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between">
          <h3 className="text-sm font-semibold font-display flex items-center gap-2 text-[#18181B] dark:text-[#FAFAFA]">
            <History className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
            <span>Auditoría de Cambios del Sistema</span>
          </h3>
          <span className="text-xs text-[#71717A] tabular-nums">
            Últimos {(state.auditLogs || []).length} registros
          </span>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAFAFA] dark:bg-[#0C0C0E] text-[#71717A] border-b border-[#E7E5E4] dark:border-[#27272A] sticky top-0">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Fecha y hora</th>
                <th className="text-left px-4 py-2.5 font-medium">Acción</th>
                <th className="text-left px-4 py-2.5 font-medium">Módulo</th>
                <th className="text-left px-4 py-2.5 font-medium">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5E4] dark:divide-[#27272A]">
              {(state.auditLogs || []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-[#71717A]">
                    Aún no hay eventos registrados en la bitácora.
                  </td>
                </tr>
              ) : (
                (state.auditLogs || []).slice(0, 50).map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[#71717A] whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 capitalize font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5 font-semibold">{log.entity}</td>
                    <td className="px-4 py-2.5 text-[#52525B] dark:text-[#A1A1AA]">{log.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
