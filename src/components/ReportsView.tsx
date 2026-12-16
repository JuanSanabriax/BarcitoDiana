import React, { useState } from 'react';
import { Download, FileSpreadsheet, TrendingUp, Upload } from 'lucide-react';
import type { AppState } from '../types/domain';
import {
  buildCsvContent,
  computeAccountingReport,
  formatDateShort,
  formatUSD,
} from '../utils/accounting';
import { downloadTextFile } from '../services/storage';

interface ReportsViewProps {
  state: AppState;
  onImportState: (next: AppState) => void;
}

export function ReportsView({ state, onImportState }: ReportsViewProps) {
  const [range, setRange] = useState<'hoy' | 'semana' | 'mes' | 'todo'>('mes');
  const [rankSort, setRankSort] = useState<'revenue' | 'profit' | 'units'>('revenue');
  const [importMsg, setImportMsg] = useState('');

  const report = computeAccountingReport(state, range);

  const sortedRanking = [...report.topProducts].sort((a, b) => {
    if (rankSort === 'profit') return b.profit - a.profit;
    if (rankSort === 'units') return b.unitsSold - a.unitsSold;
    return b.revenue - a.revenue;
  });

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
      ['SKU', 'Nombre', 'Marca', 'Categoria', 'CostoUnitario', 'PrecioLlevar', 'PrecioLocal', 'IVA', 'StockUnidades', 'StockMinimo'],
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
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (!parsed.config || !Array.isArray(parsed.products)) {
          setImportMsg('El archivo JSON no corresponde a un respaldo válido.');
          return;
        }
        onImportState(parsed);
        setImportMsg('Respaldo restaurado correctamente.');
      } catch {
        setImportMsg('Error al leer el archivo JSON.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Contabilidad Simple y Reportes
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Rentabilidad real, flujo de caja disponible, recuperación de inversión y exportaciones
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
          {(
            [
              { id: 'hoy', label: 'Hoy' },
              { id: 'semana', label: '7 días' },
              { id: 'mes', label: 'Este mes' },
              { id: 'todo', label: 'Histórico' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                range === r.id
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* P&L vs Cash Flow Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Estado de Resultados */}
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold font-display">
            Estado de Rentabilidad (Ganancia Contable)
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between py-1.5 border-b border-stone-100 dark:border-stone-800">
              <span>Ventas Totales (Contado + Fiado)</span>
              <span className="font-mono tabular-nums font-semibold">
                {formatUSD(report.totalSales)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-stone-100 dark:border-stone-800 text-stone-600 dark:text-stone-400">
              <span>(-) Costo de Mercadería Vendida (CMV)</span>
              <span className="font-mono tabular-nums">-{formatUSD(report.cogs)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-stone-100 dark:border-stone-800 font-semibold">
              <span>(=) Ganancia Bruta</span>
              <span className="font-mono tabular-nums">{formatUSD(report.grossProfit)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-stone-100 dark:border-stone-800 text-stone-600 dark:text-stone-400">
              <span>(-) Gastos Operativos</span>
              <span className="font-mono tabular-nums">-{formatUSD(report.operatingExpenses)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-stone-100 dark:border-stone-800 text-stone-600 dark:text-stone-400">
              <span>(-) Mermas y Roturas</span>
              <span className="font-mono tabular-nums">-{formatUSD(report.wasteLoss)}</span>
            </div>
            <div className="flex justify-between pt-2 text-base font-bold">
              <span>(=) Ganancia Neta Real</span>
              <span
                className={`font-mono tabular-nums ${
                  report.netProfit >= 0
                    ? 'text-green-700 dark:text-green-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {formatUSD(report.netProfit)}
              </span>
            </div>
          </div>
        </div>

        {/* Flujo de Caja Real + ROI */}
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-base font-bold font-display">
              Flujo de Caja Real vs. Ganancia Contable
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Muestra el dinero realmente disponible descontando fiados sin cobrar y separando garantías de envases.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                <p className="text-stone-500">Dinero propio disponible (Caja + Banco)</p>
                <p className="text-lg font-bold font-mono tabular-nums text-green-700 dark:text-green-400">
                  {formatUSD(report.realCashAvailable)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                <p className="text-stone-500">Garantías envases (en custodia)</p>
                <p className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {formatUSD(report.custodyCashTotal)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                <p className="text-stone-500">Fiados por cobrar (en calle)</p>
                <p className="text-base font-bold font-mono tabular-nums">
                  {formatUSD(report.totalReceivables)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                <p className="text-stone-500">Deuda con proveedores</p>
                <p className="text-base font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
                  {formatUSD(report.totalPayables)}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold font-display flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span>Recuperación de Inversión de Capital</span>
              </h3>
              <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                {report.recoveryPercent}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
              <div
                style={{ width: `${Math.min(100, report.recoveryPercent)}%` }}
                className="h-full bg-amber-700 dark:bg-amber-500 rounded-full"
              />
            </div>
            <p className="text-xs text-stone-500 font-mono tabular-nums">
              Capital invertido en equipos/mejoras: {formatUSD(report.capitalInvested)}
            </p>
          </div>
        </div>
      </div>

      {/* Product Rankings */}
      <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold font-display">
            Ranking de Productos (Por Modalidad y Rentabilidad)
          </h3>
          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl">
            {[
              { id: 'revenue', label: 'Mayor Ingreso' },
              { id: 'profit', label: 'Más Rentables' },
              { id: 'units', label: 'Más Vendidos' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setRankSort(s.id as 'revenue' | 'profit' | 'units')}
                className={`px-3 py-1 text-xs font-medium rounded-lg ${
                  rankSort === s.id
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 border-b border-stone-200 dark:border-stone-800">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Producto</th>
                <th className="text-right px-4 py-3 font-medium">Unidades</th>
                <th className="text-right px-4 py-3 font-medium">Para Llevar</th>
                <th className="text-right px-4 py-3 font-medium">En Local</th>
                <th className="text-right px-4 py-3 font-medium">Venta Total</th>
                <th className="text-right px-4 py-3 font-medium">Ganancia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
              {sortedRanking.map((row) => (
                <tr key={row.productId}>
                  <td className="px-4 py-3 font-semibold">
                    {row.name}{' '}
                    <span className="font-normal text-stone-500 capitalize">· {row.category}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{row.unitsSold}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatUSD(row.takeawayRevenue)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatUSD(row.localRevenue)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                    {formatUSD(row.revenue)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-green-700 dark:text-green-400">
                    {formatUSD(row.profit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Exports & JSON Backup */}
      <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4">
        <h3 className="text-base font-bold font-display">
          Exportación Excel / CSV y Respaldo Completo
        </h3>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={exportSalesCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <FileSpreadsheet className="w-4 h-4 text-green-700 dark:text-green-400" />
            <span>Exportar Ventas (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportInventoryCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <FileSpreadsheet className="w-4 h-4 text-green-700 dark:text-green-400" />
            <span>Exportar Inventario (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportFiadosCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <FileSpreadsheet className="w-4 h-4 text-green-700 dark:text-green-400" />
            <span>Exportar Fiados (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportSuppliersCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <FileSpreadsheet className="w-4 h-4 text-green-700 dark:text-green-400" />
            <span>Exportar Proveedores (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportJsonBackup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-medium"
          >
            <Download className="w-4 h-4" />
            <span>Descargar Respaldo JSON</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-700 text-amber-800 dark:text-amber-300 text-xs font-medium cursor-pointer hover:bg-amber-50 dark:hover:bg-amber-950/30">
            <Upload className="w-4 h-4" />
            <span>Importar Respaldo JSON</span>
            <input type="file" accept=".json" onChange={handleImportJson} className="sr-only" />
          </label>
        </div>
        {importMsg && <p className="text-xs text-amber-700 dark:text-amber-400">{importMsg}</p>}
      </div>
    </div>
  );
}
