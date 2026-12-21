import React, { useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  CheckCircle2,
  Eye,
  Lock,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import type { AppState, CashMovement, CashOrigin, CashSession, PaymentMethod } from '../types/domain';
import {
  appendAuditLog,
  computeCashRegisterSummary,
  deleteCashMovementFromState,
  formatDateTime,
  formatUSD,
  resolveBusinessBankNames,
  round2,
} from '../utils/accounting';
import { getLocalTodayKey, resetTableCustomerNamesForNewDay } from '../services/storage';
import { DataTableShell, type TableColumn } from './DataTableShell';
import { ImagePickerField } from './ImagePickerField';
import type { LightboxPayload } from './MediaLightboxModal';
import { useUiFeedback } from './ToastContext';

interface CashRegisterViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
}

export function CashRegisterView({
  state,
  onUpdateState,
  onOpenLightbox,
}: CashRegisterViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const summary = computeCashRegisterSummary(activeSession, state.cashMovements);

  const businessBanks = useMemo(
    () => resolveBusinessBankNames(state),
    [state.config.bankAccounts],
  );

  // Open drawer state
  const [openingAmount, setOpeningAmount] = useState('');
  const [openingNotes, setOpeningNotes] = useState('');

  // Manual movement form
  const [movDirection, setMovDirection] = useState<'egreso' | 'ingreso'>('egreso');
  const [outflowOrigin, setOutflowOrigin] = useState<CashOrigin>('gasto_menor');
  const [outflowMethod, setOutflowMethod] = useState<PaymentMethod>('efectivo');
  const [outflowAmount, setOutflowAmount] = useState('');
  const [outflowDesc, setOutflowDesc] = useState('');
  const [outflowBank, setOutflowBank] = useState(businessBanks[0] || 'Banco Pichincha');
  const [outflowRef, setOutflowRef] = useState('');
  const [outflowMediaId, setOutflowMediaId] = useState<string | undefined>(undefined);
  const [movSearch, setMovSearch] = useState('');

  // Close / Arqueo form
  const [countedCash, setCountedCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [showArqueoModal, setShowArqueoModal] = useState(false);

  const handleOpenCash = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.max(0, Number(openingAmount) || 0);
    onUpdateState((prev) => {
      const { state: cleaned } = resetTableCustomerNamesForNewDay(prev);
      return appendAuditLog(
        {
          ...cleaned,
          config: { ...cleaned.config, lastOperationDate: getLocalTodayKey() },
          cashSessions: [
            {
              id: `sess_${Date.now()}`,
              openedAt: new Date().toISOString(),
              openingAmount: round2(amount),
              status: 'abierta',
              notes: openingNotes.trim(),
            },
            ...cleaned.cashSessions,
          ],
        },
        {
          action: 'crear',
          entity: 'Caja',
          detail: `Apertura de turno con base ${formatUSD(amount)}`,
        },
      );
    });
    showToast('Caja abierta correctamente', 'success');
    setOpeningAmount('');
    setOpeningNotes('');
  };

  const handleManualMovement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const amt = Math.max(0, Number(outflowAmount) || 0);
    if (amt <= 0 || !outflowDesc.trim()) return;

    const isCustody =
      outflowOrigin === 'devolucion_envase' || outflowOrigin === 'deposito_envase';

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          cashMovements: [
            {
              id: `cm_${Date.now()}`,
              sessionId: activeSession.id,
              createdAt: new Date().toISOString(),
              direction: movDirection,
              origin: outflowOrigin,
              method: outflowMethod,
              amount: round2(amt),
              description: outflowDesc.trim(),
              isCustodyDeposit: isCustody,
              ...(outflowMethod === 'transferencia'
                ? {
                    bankName: outflowBank,
                    transferRef: outflowRef.trim(),
                    transferMediaId: outflowMediaId,
                    transferStatus: 'verificado' as const,
                  }
                : {}),
            },
            ...prev.cashMovements,
          ],
        },
        {
          action: 'crear',
          entity: 'Movimiento de Caja',
          detail: `${movDirection === 'ingreso' ? 'Ingreso' : 'Salida'} ${formatUSD(amt)} (${outflowMethod}) · ${outflowDesc.trim()}`,
        },
      ),
    );
    showToast('Movimiento registrado en caja', 'success');
    setOutflowAmount('');
    setOutflowDesc('');
    setOutflowRef('');
    setOutflowMediaId(undefined);
  };

  const handleDeleteMovement = async (m: CashMovement) => {
    const ok = await confirm({
      title: 'Eliminar movimiento de caja',
      message: `Se eliminará "${m.description}" (${formatUSD(m.amount)}) del turno actual.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => deleteCashMovementFromState(prev, m.id));
    showToast('Movimiento eliminado', 'info');
  };

  const handleCloseArqueo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const realCounted = Math.max(0, Number(countedCash) || 0);
    const expected = summary.totalCashInDrawer;
    const diff = round2(realCounted - expected);

    onUpdateState((prev) => {
      const { state: cleaned } = resetTableCustomerNamesForNewDay(prev);
      return appendAuditLog(
        {
          ...cleaned,
          cashSessions: cleaned.cashSessions.map((s) =>
            s.id === activeSession.id
              ? {
                  ...s,
                  closedAt: new Date().toISOString(),
                  expectedCash: expected,
                  countedCash: round2(realCounted),
                  difference: diff,
                  status: 'cerrada',
                  notes: closeNotes.trim() || s.notes,
                }
              : s,
          ),
        },
        {
          action: 'cobrar',
          entity: 'Arqueo de Caja',
          detail: `Cierre de caja: contado ${formatUSD(realCounted)} (esperado ${formatUSD(expected)})`,
        },
      );
    });
    showToast('Arqueo y cierre de caja guardado', 'success');
    setShowArqueoModal(false);
    setCountedCash('');
    setCloseNotes('');
  };

  const sessionMovements = useMemo(() => {
    if (!activeSession) return [];
    const q = movSearch.trim().toLowerCase();
    return state.cashMovements.filter((m) => {
      if (m.sessionId !== activeSession.id) return false;
      if (!q) return true;
      return (
        m.description.toLowerCase().includes(q) ||
        m.method.toLowerCase().includes(q) ||
        (m.bankName || '').toLowerCase().includes(q)
      );
    });
  }, [activeSession, state.cashMovements, movSearch]);

  const movementColumns: TableColumn<CashMovement>[] = [
    {
      key: 'time',
      header: 'Hora',
      sortValue: (m) => m.createdAt,
      render: (m) => (
        <span className="text-[#71717A] font-mono tabular-nums whitespace-nowrap">
          {new Date(m.createdAt).toLocaleTimeString('es-EC', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'Concepto',
      render: (m) => (
        <div>
          <span className="text-[#18181B] dark:text-[#FAFAFA]">{m.description}</span>
          {m.isCustodyDeposit && (
            <span className="ml-1.5 text-[11px] text-[#9A3412] dark:text-[#D97706] font-medium">
              · Custodia envase
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Método · Origen',
      render: (m) => (
        <span className="text-[#71717A] dark:text-[#A1A1AA]">
          <span className="capitalize">{m.method}</span> · {m.origin.replace('_', ' ')}
          {m.bankName ? ` · ${m.bankName}` : ''}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Monto',
      align: 'right',
      sortValue: (m) => (m.direction === 'ingreso' ? m.amount : -m.amount),
      render: (m) => (
        <span
          className={`inline-flex items-center gap-1 font-mono tabular-nums font-semibold whitespace-nowrap ${
            m.direction === 'ingreso'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-700 dark:text-red-400'
          }`}
        >
          {m.direction === 'ingreso' ? (
            <ArrowUpCircle className="w-3.5 h-3.5" />
          ) : (
            <ArrowDownCircle className="w-3.5 h-3.5" />
          )}
          {m.direction === 'ingreso' ? '+' : '-'}
          {formatUSD(m.amount)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Acción',
      align: 'right',
      render: (m) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          {m.transferMediaId && (
            <button
              type="button"
              onClick={() =>
                onOpenLightbox({
                  title: m.description,
                  subtitle: `${m.bankName || 'Banco'} · ${formatUSD(m.amount)}`,
                  mediaId: m.transferMediaId,
                })
              }
              aria-label="Ver captura movimiento"
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] inline-flex"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleDeleteMovement(m)}
            aria-label="Eliminar movimiento"
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 hover:bg-red-50 inline-flex"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const sessionColumns: TableColumn<CashSession>[] = [
    {
      key: 'openedAt',
      header: 'Apertura / Cierre',
      sortValue: (s) => s.openedAt,
      render: (s) => (
        <div>
          <p className="font-medium text-[#18181B] dark:text-[#FAFAFA] tabular-nums">
            {formatDateTime(s.openedAt)}
          </p>
          {s.closedAt && (
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] tabular-nums">
              Cerrada: {formatDateTime(s.closedAt)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'openingAmount',
      header: 'Base',
      align: 'right',
      sortValue: (s) => s.openingAmount,
      render: (s) => <span className="font-mono tabular-nums">{formatUSD(s.openingAmount)}</span>,
    },
    {
      key: 'expectedCash',
      header: 'Esperado',
      align: 'right',
      render: (s) => (
        <span className="font-mono tabular-nums">
          {typeof s.expectedCash === 'number'
            ? formatUSD(s.expectedCash)
            : formatUSD(summary.totalCashInDrawer)}
        </span>
      ),
    },
    {
      key: 'countedCash',
      header: 'Contado real',
      align: 'right',
      render: (s) => (
        <span className="font-mono tabular-nums">
          {typeof s.countedCash === 'number' ? formatUSD(s.countedCash) : '—'}
        </span>
      ),
    },
    {
      key: 'difference',
      header: 'Diferencia',
      align: 'right',
      render: (s) => (
        <span
          className={`font-mono tabular-nums font-semibold ${
            typeof s.difference !== 'number'
              ? 'text-[#71717A]'
              : s.difference === 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : s.difference > 0
                  ? 'text-[#9A3412] dark:text-[#D97706]'
                  : 'text-red-700 dark:text-red-400'
          }`}
        >
          {typeof s.difference === 'number'
            ? s.difference === 0
              ? '$0.00 (Cuadrado)'
              : `${s.difference > 0 ? 'Sobra ' : 'Falta '}${formatUSD(Math.abs(s.difference))}`
            : 'En curso'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      align: 'right',
      render: (s) => (
        <span
          className={`font-medium ${
            s.status === 'abierta'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-[#71717A]'
          }`}
        >
          {s.status === 'abierta' ? 'Abierta' : 'Cerrada'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
            Control de Caja y Arqueo
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Separación estricta entre efectivo en gaveta, transferencias bancarias y garantías de envases
          </p>
        </div>

        {activeSession && (
          <button
            type="button"
            onClick={() => {
              setCountedCash(summary.totalCashInDrawer.toFixed(2));
              setShowArqueoModal(true);
            }}
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Cerrar / Arqueo de Caja</span>
          </button>
        )}
      </div>

      {!activeSession ? (
        <form
          onSubmit={handleOpenCash}
          className="surface-card rounded-xl p-5 max-w-lg space-y-4"
        >
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
            <h3 className="text-base font-semibold font-display">Caja cerrada — Abrir turno</h3>
          </div>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Ingresa tu monto base inicial (sencillo/cambio) para comenzar a registrar ventas y movimientos.
          </p>
          <div>
            <label htmlFor="open-cash-amt" className="block text-xs font-medium mb-1">
              Monto base inicial en efectivo ($)
            </label>
            <input
              id="open-cash-amt"
              type="number"
              step="0.01"
              min={0}
              required
              value={openingAmount}
              onChange={(e) => setOpeningAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-base focus:outline-none focus:border-[#9A3412]"
            />
          </div>
          <div>
            <label htmlFor="open-cash-notes" className="block text-xs font-medium mb-1">
              Observación de apertura (opcional)
            </label>
            <input
              id="open-cash-notes"
              type="text"
              value={openingNotes}
              onChange={(e) => setOpeningNotes(e.target.value)}
              placeholder="Ej. Turno tarde/noche"
              className="w-full px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
          >
            Abrir Caja
          </button>
        </form>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="surface-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Efectivo Propio en Gaveta
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#F5D77F]">
                {formatUSD(summary.ownCashInDrawer)}
              </p>
              <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums">
                Base {formatUSD(summary.openingAmount)} · Total cajón {formatUSD(summary.totalCashInDrawer)}
              </p>
            </div>

            <div className="surface-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Transferencias en Banco (Turno)
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
                {formatUSD(summary.totalTransfers)}
              </p>
              <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums">
                Tarjeta: {formatUSD(summary.totalCards)}
              </p>
            </div>

            <div className="surface-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Custodia de Envases (Efectivo)
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-[#9A6B12] dark:text-[#D4AF37]">
                {formatUSD(summary.custodyDepositsInDrawer)}
              </p>
              <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums">
                Recibidos {formatUSD(summary.depositsReceivedCash)} · Devueltos {formatUSD(summary.depositsReturnedCash)}
              </p>
            </div>

            <div className="surface-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Ingresos Efectivo del Turno
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatUSD(summary.salesCash + summary.fiadoCollectionsCash)}
              </p>
              <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums">
                Ventas {formatUSD(summary.salesCash)} · Abonos {formatUSD(summary.fiadoCollectionsCash)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleManualMovement}
              className="lg:col-span-4 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <PlusCircle className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
                <h3 className="text-sm font-semibold font-display">Registrar Movimiento Manual</h3>
              </div>

              <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] rounded-md text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMovDirection('egreso');
                    setOutflowOrigin('gasto_menor');
                  }}
                  className={`py-1.5 rounded font-medium ${
                    movDirection === 'egreso'
                      ? 'bg-white dark:bg-[#141416] text-red-700 dark:text-red-400'
                      : 'text-[#71717A]'
                  }`}
                >
                  Salida / Egreso
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMovDirection('ingreso');
                    setOutflowOrigin('deposito_envase');
                  }}
                  className={`py-1.5 rounded font-medium ${
                    movDirection === 'ingreso'
                      ? 'bg-white dark:bg-[#141416] text-emerald-700 dark:text-emerald-400'
                      : 'text-[#71717A]'
                  }`}
                >
                  Entrada / Ingreso
                </button>
              </div>

              <div>
                <label htmlFor="outflow-origin" className="block text-xs font-medium mb-1">
                  Motivo
                </label>
                <select
                  id="outflow-origin"
                  value={outflowOrigin}
                  onChange={(e) => setOutflowOrigin(e.target.value as CashOrigin)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                >
                  {movDirection === 'egreso' ? (
                    <>
                      <option value="gasto_menor">Gasto menor (hielo, limpieza, fundas)</option>
                      <option value="pago_proveedor">Pago o abono a proveedor</option>
                      <option value="pago_empleado">Pago a empleado</option>
                      <option value="devolucion_envase">Devolución depósito de envase</option>
                      <option value="retiro_dueno">Retiro personal del dueño</option>
                    </>
                  ) : (
                    <>
                      <option value="deposito_envase">Depósito garantía envase</option>
                      <option value="apertura">Ingreso de sencillo / refuerzo</option>
                      <option value="abono_fiado">Ingreso varios / ajuste</option>
                    </>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="outflow-method" className="block text-xs font-medium mb-1">
                    Medio
                  </label>
                  <select
                    id="outflow-method"
                    value={outflowMethod}
                    onChange={(e) => setOutflowMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                  >
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="outflow-amount" className="block text-xs font-medium mb-1">
                    Monto ($)
                  </label>
                  <input
                    id="outflow-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={outflowAmount}
                    onChange={(e) => setOutflowAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
                  />
                </div>
              </div>

              {outflowMethod === 'transferencia' && (
                <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={outflowBank}
                      onChange={(e) => setOutflowBank(e.target.value)}
                      className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs"
                    >
                      {businessBanks.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                      {outflowBank && !businessBanks.includes(outflowBank) && (
                        <option value={outflowBank}>{outflowBank}</option>
                      )}
                    </select>
                    <input
                      type="text"
                      value={outflowRef}
                      onChange={(e) => setOutflowRef(e.target.value)}
                      placeholder="Referencia"
                      className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs"
                    />
                  </div>
                  <ImagePickerField
                    label="Comprobante de transferencia"
                    kind="transfer"
                    mediaId={outflowMediaId}
                    onChange={(next) => setOutflowMediaId(next.mediaId)}
                    compact
                  />
                </div>
              )}

              <div>
                <label htmlFor="outflow-desc" className="block text-xs font-medium mb-1">
                  Detalle / Descripción
                </label>
                <input
                  id="outflow-desc"
                  type="text"
                  required
                  value={outflowDesc}
                  onChange={(e) => setOutflowDesc(e.target.value)}
                  placeholder="Ej. Compra 4 fundas de hielo extra"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2 px-4 rounded-md bg-[#18181B] dark:bg-[#FAFAFA] text-white dark:text-[#18181B] text-xs font-medium hover:opacity-90 transition-opacity"
              >
                Registrar Movimiento
              </button>
            </form>

            <div className="lg:col-span-8">
              <DataTableShell
                rows={sessionMovements}
                columns={movementColumns}
                rowKey={(m) => m.id}
                searchQuery={movSearch}
                onSearchChange={setMovSearch}
                searchPlaceholder="Buscar movimiento del turno..."
                emptyTitle="Sin movimientos en esta sesión"
                emptyDescription="Aún no hay ingresos ni egresos registrados en el turno actual."
                toolbarRight={
                  <span className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] tabular-nums">
                    Apertura: {formatDateTime(activeSession.openedAt)}
                  </span>
                }
              />
            </div>
          </div>
        </>
      )}

      {/* Closure History */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
          Historial de Arqueos y Cierres
        </h3>
        <DataTableShell
          rows={state.cashSessions}
          columns={sessionColumns}
          rowKey={(s) => s.id}
          pageSize={10}
          emptyTitle="Aún no has abierto ninguna sesión de caja"
          emptyDescription="Al abrir y cerrar turnos aparecerá aquí el historial completo de arqueos."
        />
      </div>

      {/* Arqueo Modal */}
      {showArqueoModal && activeSession && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCloseArqueo}
            className="surface-card rounded-2xl max-w-md w-full p-5 space-y-4 border border-[#D4AF37]/30"
          >
            <h3 className="text-base font-semibold font-display text-[#18181B] dark:text-[#F5D77F]">
              Cierre y Arqueo de Caja
            </h3>
            <div className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-[#0A0A0C] border border-black/10 dark:border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between text-[#71717A] dark:text-[#A1A1AA]">
                <span>(+) Fondo inicial</span>
                <span className="font-mono tabular-nums">{formatUSD(summary.openingAmount)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>(+) Ventas en efectivo</span>
                <span className="font-mono tabular-nums">+{formatUSD(summary.salesCash)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>(+) Abonos fiados en efectivo</span>
                <span className="font-mono tabular-nums">+{formatUSD(summary.fiadoCollectionsCash)}</span>
              </div>
              <div className="flex justify-between text-red-700 dark:text-red-400">
                <span>(-) Gastos / Egresos en efectivo</span>
                <span className="font-mono tabular-nums">-{formatUSD(summary.outflowsOwnCash)}</span>
              </div>
              <div className="flex justify-between font-medium border-t border-black/10 dark:border-white/10 pt-1.5">
                <span>Efectivo propio esperado:</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatUSD(summary.ownCashInDrawer)}
                </span>
              </div>
              <div className="flex justify-between text-[#9A6B12] dark:text-[#D4AF37]">
                <span>(+) Garantías de envases (custodia):</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatUSD(summary.custodyDepositsInDrawer)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold border-t border-black/10 dark:border-white/10 pt-1.5">
                <span>(=) Total efectivo esperado:</span>
                <span className="font-mono tabular-nums text-[#18181B] dark:text-[#F5D77F]">
                  {formatUSD(summary.totalCashInDrawer)}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="arqueo-counted" className="block text-xs font-medium mb-1">
                Efectivo real contado en cajón ($)
              </label>
              <input
                id="arqueo-counted"
                type="number"
                step="0.01"
                min={0}
                required
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-base focus:outline-none focus:border-[#9A3412]"
              />
            </div>

            {countedCash !== '' && (
              <div className="text-xs font-medium">
                Diferencia:{' '}
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    round2(Number(countedCash) - summary.totalCashInDrawer) === 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[#9A3412] dark:text-[#D97706]'
                  }`}
                >
                  {formatUSD(round2(Number(countedCash) - summary.totalCashInDrawer))}
                </span>
              </div>
            )}

            <div>
              <label htmlFor="arqueo-notes" className="block text-xs font-medium mb-1">
                Notas de cierre
              </label>
              <input
                id="arqueo-notes"
                type="text"
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Ej. Cierre nocturno sin novedades"
                className="w-full px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowArqueoModal(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Guardar Arqueo</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
