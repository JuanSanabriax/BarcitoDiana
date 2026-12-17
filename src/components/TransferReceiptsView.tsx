import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Eye, Landmark } from 'lucide-react';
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

export function TransferReceiptsView({
  state,
  onUpdateState,
  onOpenLightbox,
}: TransferReceiptsViewProps) {
  const { showToast } = useUiFeedback();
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
      <div>
        <h2 className="text-xl font-semibold font-display tracking-tight text-[#18181B] dark:text-[#FAFAFA]">
          Comprobantes de Transferencia
        </h2>
        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
          Conciliación bancaria de cobros en POS, pagos a proveedores, gastos y nómina
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Transferencias Recibidas (Ventas)
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatUSD(totalIngresos)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Transferencias Emitidas (Gastos/Nómina)
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
            {formatUSD(totalEgresos)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Pendientes por Verificar</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#9A3412] dark:text-[#D97706]">
            {pendingCount}
          </p>
        </div>
      </div>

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
                    ? 'bg-[#9A3412] text-white'
                    : 'border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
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
                    ? 'bg-[#18181B] dark:bg-[#FAFAFA] text-white dark:text-[#18181B]'
                    : 'border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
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
    </div>
  );
}
