import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Eye, Landmark, LayoutGrid, List, Search } from 'lucide-react';
import { useMediaUrl } from '../services/mediaStore';
import type { AppState, TransferVerificationStatus } from '../types/domain';
import {
  formatDateTime,
  formatUSD,
  updateExpenseInState,
  updatePayrollPaymentInState,
  updatePurchaseInState,
  updateSalePaymentInState,
} from '../utils/accounting';
import { DataTableShell, type TableColumn } from './DataTableShell';
import type { LightboxPayload } from './MediaLightboxModal';
import { useUiFeedback } from './ToastContext';

interface TransferReceiptsViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
}

interface ConsolidatedTransfer {
  id: string;
  sourceKind: 'venta' | 'gasto' | 'compra' | 'nomina';
  sourceId: string;
  dateIso: string;
  direction: 'ingreso' | 'egreso';
  title: string;
  bankName: string;
  refNumber: string;
  amount: number;
  mediaId?: string;
  status: TransferVerificationStatus;
}

function MiniThumb({ mediaId, onClick }: { mediaId?: string; onClick: () => void }) {
  const src = useMediaUrl(mediaId);
  if (!mediaId) {
    return <span className="text-[11px] text-[#71717A]">Sin captura</span>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-[#18181B] dark:text-[#FAFAFA] text-[11px] font-medium hover:border-[#9A3412]"
    >
      {src ? (
        <img src={src} alt="Comprobante" className="w-4 h-4 rounded object-cover" />
      ) : (
        <Eye className="w-3.5 h-3.5 text-[#9A3412]" />
      )}
      <span>Ver</span>
    </button>
  );
}

function GalleryThumb({
  mediaId,
  title,
  onClick,
}: {
  mediaId?: string;
  title: string;
  onClick: () => void;
}) {
  const src = useMediaUrl(mediaId);
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative w-full h-40 rounded-lg overflow-hidden border border-black/10 dark:border-[#D4AF37]/25 bg-[#FAFAFA] dark:bg-[#0A0A0C] group"
    >
      {src ? (
        <img
          src={src}
          alt={title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-[#71717A]">
          <Landmark className="w-7 h-7 opacity-40" />
          <span className="text-[11px]">Sin captura adjunta</span>
        </div>
      )}
      {src && (
        <span className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-black/70 text-[#F5D77F] text-[10px] font-semibold inline-flex items-center gap-1 backdrop-blur-xs">
          <Eye className="w-3 h-3" />
          Ampliar
        </span>
      )}
    </button>
  );
}

export function TransferReceiptsView({
  state,
  onUpdateState,
  onOpenLightbox,
}: TransferReceiptsViewProps) {
  const { showToast } = useUiFeedback();
  const [viewMode, setViewMode] = useState<'galeria' | 'tabla'>('galeria');
  const [filterStatus, setFilterStatus] = useState<'todos' | 'pendiente' | 'verificado'>('todos');
  const [filterDir, setFilterDir] = useState<'todos' | 'ingreso' | 'egreso'>('todos');
  const [search, setSearch] = useState('');

  const items = useMemo<ConsolidatedTransfer[]>(() => {
    const list: ConsolidatedTransfer[] = [];

    for (const s of state.sales) {
      if (s.status === 'anulada' || s.transferPaid <= 0) continue;
      list.push({
        id: `tr_sale_${s.id}`,
        sourceKind: 'venta',
        sourceId: s.id,
        dateIso: s.createdAt,
        direction: 'ingreso',
        title: `Venta ${s.invoiceSequential} · ${s.customerName}`,
        bankName: s.bankName || 'Sin banco',
        refNumber: s.transferRef || '',
        amount: s.transferPaid,
        mediaId: s.transferMediaId,
        status: s.transferStatus || 'pendiente',
      });
    }

    for (const e of state.expenses) {
      if (e.method !== 'transferencia') continue;
      list.push({
        id: `tr_exp_${e.id}`,
        sourceKind: 'gasto',
        sourceId: e.id,
        dateIso: e.createdAt,
        direction: 'egreso',
        title: `${e.kind === 'gasto' ? 'Gasto' : 'Inversión'}: ${e.description}`,
        bankName: e.bankName || 'Sin banco',
        refNumber: e.transferRef || '',
        amount: e.amount,
        mediaId: e.transferMediaId,
        status: e.transferStatus || 'verificado',
      });
    }

    for (const p of state.purchases) {
      if (p.paymentMethod !== 'transferencia' || p.paidAmount <= 0) continue;
      list.push({
        id: `tr_pur_${p.id}`,
        sourceKind: 'compra',
        sourceId: p.id,
        dateIso: p.createdAt,
        direction: 'egreso',
        title: `Compra a ${p.supplierName}`,
        bankName: p.bankName || 'Sin banco',
        refNumber: p.transferRef || '',
        amount: p.paidAmount,
        mediaId: p.transferMediaId,
        status: p.transferStatus || 'verificado',
      });
    }

    for (const pay of state.payrollPayments || []) {
      if (pay.method !== 'transferencia' || pay.amount <= 0) continue;
      list.push({
        id: `tr_pay_${pay.id}`,
        sourceKind: 'nomina',
        sourceId: pay.id,
        dateIso: pay.createdAt || `${pay.date}T12:00:00.000Z`,
        direction: 'egreso',
        title: `Nómina: ${pay.employeeName} · ${pay.concept}`,
        bankName: pay.bankName || 'Sin banco',
        refNumber: pay.transferRef || '',
        amount: pay.amount,
        mediaId: pay.transferMediaId,
        status: pay.transferStatus || 'verificado',
      });
    }

    return list.sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [state]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (filterStatus !== 'todos' && it.status !== filterStatus) return false;
      if (filterDir !== 'todos' && it.direction !== filterDir) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.bankName.toLowerCase().includes(q) ||
        it.refNumber.toLowerCase().includes(q)
      );
    });
  }, [items, filterStatus, filterDir, search]);

  const toggleVerify = (item: ConsolidatedTransfer) => {
    const nextStatus: TransferVerificationStatus =
      item.status === 'verificado' ? 'pendiente' : 'verificado';

    onUpdateState((prev) => {
      if (item.sourceKind === 'venta') {
        const s = prev.sales.find((x) => x.id === item.sourceId);
        if (!s) return prev;
        return updateSalePaymentInState(prev, s.id, {
          cashPaid: s.cashPaid,
          transferPaid: s.transferPaid,
          cardPaid: s.cardPaid,
          fiadoAmount: s.fiadoAmount,
          bankName: s.bankName,
          transferRef: s.transferRef,
          transferHolder: s.transferHolder,
          transferMediaId: s.transferMediaId,
          transferStatus: nextStatus,
          transferNotes: s.transferNotes,
        });
      }
      if (item.sourceKind === 'gasto') {
        const e = prev.expenses.find((x) => x.id === item.sourceId);
        if (!e) return prev;
        return updateExpenseInState(prev, e.id, { ...e, transferStatus: nextStatus });
      }
      if (item.sourceKind === 'compra') {
        const p = prev.purchases.find((x) => x.id === item.sourceId);
        if (!p) return prev;
        return updatePurchaseInState(prev, p.id, { ...p, transferStatus: nextStatus });
      }
      const pay = (prev.payrollPayments || []).find((x) => x.id === item.sourceId);
      if (!pay) return prev;
      return updatePayrollPaymentInState(prev, pay.id, { ...pay, transferStatus: nextStatus });
    });

    showToast(
      nextStatus === 'verificado' ? 'Transferencia verificada' : 'Marcada como pendiente',
    );
  };

  const totalIngresos = items
    .filter((i) => i.direction === 'ingreso')
    .reduce((s, i) => s + i.amount, 0);
  const totalEgresos = items
    .filter((i) => i.direction === 'egreso')
    .reduce((s, i) => s + i.amount, 0);
  const pendingCount = items.filter((i) => i.status === 'pendiente').length;

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, ConsolidatedTransfer[]>();
    for (const item of filtered) {
      const dateKey = (item.dateIso || '').slice(0, 10) || 'sin-fecha';
      const arr = groups.get(dateKey) || [];
      arr.push(item);
      groups.set(dateKey, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const columns: TableColumn<ConsolidatedTransfer>[] = [
    {
      key: 'fecha',
      header: 'Fecha',
      sortValue: (i) => i.dateIso,
      render: (i) => (
        <span className="text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums whitespace-nowrap">
          {formatDateTime(i.dateIso)}
        </span>
      ),
    },
    {
      key: 'concepto',
      header: 'Concepto',
      sortValue: (i) => i.title,
      render: (i) => (
        <div className="min-w-[180px]">
          <span className="text-[11px] font-medium uppercase text-[#71717A] dark:text-[#A1A1AA] mr-1.5">
            {i.sourceKind} ·
          </span>
          <span className="font-medium text-[#18181B] dark:text-[#FAFAFA]">{i.title}</span>
        </div>
      ),
    },
    {
      key: 'banco',
      header: 'Banco / Referencia',
      sortValue: (i) => i.bankName,
      render: (i) => (
        <div>
          <p className="inline-flex items-center gap-1 font-medium text-[#18181B] dark:text-[#FAFAFA]">
            <Landmark className="w-3 h-3 text-[#71717A]" />
            <span>{i.bankName}</span>
          </p>
          {i.refNumber && (
            <p className="text-[11px] font-mono text-[#71717A]">Ref: {i.refNumber}</p>
          )}
        </div>
      ),
    },
    {
      key: 'captura',
      header: 'Captura',
      render: (i) => (
        <MiniThumb
          mediaId={i.mediaId}
          onClick={() =>
            onOpenLightbox({
              title: i.title,
              subtitle: `${i.bankName} · Ref: ${i.refNumber || 'S/N'} · ${formatUSD(i.amount)}`,
              mediaId: i.mediaId,
              canVerify: true,
              isVerified: i.status === 'verificado',
              onToggleVerify: () => toggleVerify(i),
            })
          }
        />
      ),
    },
    {
      key: 'monto',
      header: 'Monto',
      align: 'right',
      sortValue: (i) => i.amount,
      render: (i) => (
        <span
          className={`font-mono font-bold tabular-nums ${
            i.direction === 'ingreso'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-700 dark:text-red-400'
          }`}
        >
          {i.direction === 'ingreso' ? '+' : '-'}
          {formatUSD(i.amount)}
        </span>
      ),
    },
    {
      key: 'estado',
      header: 'Estado',
      align: 'right',
      sortValue: (i) => i.status,
      render: (i) => (
        <button
          type="button"
          onClick={() => toggleVerify(i)}
          className={`px-2.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap ${
            i.status === 'verificado'
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
              : 'border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-[#9A3412] dark:text-[#D97706]'
          }`}
        >
          {i.status === 'verificado' ? (
            <>
              <CheckCircle2 className="w-3 h-3" />
              <span>Verificado</span>
            </>
          ) : (
            <>
              <Clock className="w-3 h-3" />
              <span>Pendiente</span>
            </>
          )}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display tracking-tight text-[#18181B] dark:text-[#FAFAFA]">
            Galería de Transferencias y Comprobantes
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Conciliación visual agrupada por fecha con visor a pantalla completa
          </p>
        </div>

        <div className="surface-card inline-flex items-center gap-1 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('galeria')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              viewMode === 'galeria'
                ? 'btn-primary'
                : 'text-[#71717A] hover:text-[#18181B] dark:hover:text-[#F5D77F]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Galería</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tabla')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              viewMode === 'tabla'
                ? 'btn-primary'
                : 'text-[#71717A] hover:text-[#18181B] dark:hover:text-[#F5D77F]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Tabla</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-card rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Transferencias Recibidas (Ventas)
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatUSD(totalIngresos)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Transferencias Emitidas (Gastos/Nómina)
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
            {formatUSD(totalEgresos)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Pendientes por Verificar</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#9A6B12] dark:text-[#F5D77F]">
            {pendingCount}
          </p>
        </div>
      </div>

      {viewMode === 'galeria' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(['todos', 'pendiente', 'verificado'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setFilterStatus(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                    filterStatus === s
                      ? 'btn-primary'
                      : 'surface-card text-[#52525B] dark:text-[#A1A1AA]'
                  }`}
                >
                  {s === 'todos' ? 'Todos estados' : s}
                </button>
              ))}
              {(['todos', 'ingreso', 'egreso'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setFilterDir(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                    filterDir === d
                      ? 'bg-[#18181B] dark:bg-[#F5D77F] text-white dark:text-[#0A0A0C]'
                      : 'surface-card text-[#52525B] dark:text-[#A1A1AA]'
                  }`}
                >
                  {d === 'todos' ? 'Entradas y Salidas' : d === 'ingreso' ? 'Cobros' : 'Pagos'}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por banco, ref o cliente..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#121216] text-xs focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          {groupedByDate.length === 0 ? (
            <div className="surface-card rounded-xl p-10 text-center space-y-2">
              <Landmark className="w-8 h-8 text-[#D4AF37]/60 mx-auto" />
              <p className="text-sm font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                No hay transferencias registradas
              </p>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Cuando cobres por Transferencia / DeUna o registres pagos bancarios con foto, aparecerán aquí agrupados por fecha.
              </p>
            </div>
          ) : (
            groupedByDate.map(([dateKey, groupItems]) => {
              const formattedDate = new Date(`${dateKey}T12:00:00`).toLocaleDateString('es-EC', {
                weekday: 'long',
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              });
              return (
                <div key={dateKey} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-black/10 dark:border-[#D4AF37]/20 pb-1.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9A6B12] dark:text-[#F5D77F]">
                      {formattedDate}
                    </h3>
                    <span className="text-[11px] font-mono text-[#71717A] tabular-nums">
                      {groupItems.length} comprobante(s)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {groupItems.map((item) => (
                      <div
                        key={item.id}
                        className="surface-card surface-card-hover rounded-xl p-3 space-y-2.5 flex flex-col"
                      >
                        <GalleryThumb
                          mediaId={item.mediaId}
                          title={item.title}
                          onClick={() =>
                            onOpenLightbox({
                              title: item.title,
                              subtitle: `${item.bankName} · Ref: ${item.refNumber || 'S/N'} · ${formatUSD(item.amount)}`,
                              mediaId: item.mediaId,
                              canVerify: true,
                              isVerified: item.status === 'verificado',
                              onToggleVerify: () => toggleVerify(item),
                            })
                          }
                        />
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#18181B] dark:text-[#FAFAFA] truncate">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-[#71717A] truncate">
                              {item.bankName}
                              {item.refNumber ? ` · ${item.refNumber}` : ''}
                            </p>
                          </div>
                          <span
                            className={`text-sm font-bold font-mono tabular-nums shrink-0 ${
                              item.direction === 'ingreso'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {item.direction === 'ingreso' ? '+' : '-'}
                            {formatUSD(item.amount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1 mt-auto border-t border-black/5 dark:border-white/5">
                          <span className="text-[10px] font-mono text-[#71717A]">
                            {formatDateTime(item.dateIso)}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleVerify(item)}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 ${
                              item.status === 'verificado'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                : 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#9A6B12] dark:text-[#F5D77F]'
                            }`}
                          >
                            {item.status === 'verificado' ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                Verificado
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                Pendiente
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <DataTableShell
          rows={filtered}
          columns={columns}
          rowKey={(i) => i.id}
          searchQuery={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar por banco, referencia o concepto..."
          defaultSort={{ key: 'fecha', dir: 'desc' }}
          filterSlot={
            <div className="flex flex-wrap gap-1.5">
              {(['todos', 'pendiente', 'verificado'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setFilterStatus(s)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize ${
                    filterStatus === s
                      ? 'btn-primary'
                      : 'border border-black/10 dark:border-white/10 text-[#52525B] dark:text-[#A1A1AA]'
                  }`}
                >
                  {s === 'todos' ? 'Todos estados' : s}
                </button>
              ))}
              {(['todos', 'ingreso', 'egreso'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setFilterDir(d)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize ${
                    filterDir === d
                      ? 'bg-[#18181B] dark:bg-[#F5D77F] text-white dark:text-[#0A0A0C]'
                      : 'border border-black/10 dark:border-white/10 text-[#52525B] dark:text-[#A1A1AA]'
                  }`}
                >
                  {d === 'todos' ? 'Entradas y Salidas' : d === 'ingreso' ? 'Cobros' : 'Pagos'}
                </button>
              ))}
            </div>
          }
          emptyTitle="No hay transferencias registradas"
          emptyDescription="Los cobros y egresos realizados por transferencia bancaria aparecerán aquí para conciliación."
        />
      )}
    </div>
  );
}
