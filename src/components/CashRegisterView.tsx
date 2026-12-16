import React, { useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  CheckCircle2,
  Lock,
  PlusCircle,
} from 'lucide-react';
import type { AppState, CashOrigin, PaymentMethod } from '../types/domain';
import {
  computeCashRegisterSummary,
  formatDateTime,
  formatUSD,
  round2,
} from '../utils/accounting';

interface CashRegisterViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

export function CashRegisterView({ state, onUpdateState }: CashRegisterViewProps) {
  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const summary = computeCashRegisterSummary(activeSession, state.cashMovements);

  // Open drawer state — starts blank so the owner enters real opening amount
  const [openingAmount, setOpeningAmount] = useState('');
  const [openingNotes, setOpeningNotes] = useState('');

  // Manual outflow form
  const [outflowOrigin, setOutflowOrigin] = useState<CashOrigin>('gasto_menor');
  const [outflowMethod, setOutflowMethod] = useState<PaymentMethod>('efectivo');
  const [outflowAmount, setOutflowAmount] = useState('');
  const [outflowDesc, setOutflowDesc] = useState('');

  // Close / Arqueo form
  const [countedCash, setCountedCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [showArqueoModal, setShowArqueoModal] = useState(false);

  const handleOpenCash = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.max(0, Number(openingAmount) || 0);
    onUpdateState((prev) => ({
      ...prev,
      cashSessions: [
        {
          id: `sess_${Date.now()}`,
          openedAt: new Date().toISOString(),
          openingAmount: round2(amount),
          status: 'abierta',
          notes: openingNotes.trim(),
        },
        ...prev.cashSessions,
      ],
    }));
    setOpeningAmount('');
    setOpeningNotes('');
  };

  const handleManualOutflow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const amt = Math.max(0, Number(outflowAmount) || 0);
    if (amt <= 0 || !outflowDesc.trim()) return;

    const isCustody = outflowOrigin === 'devolucion_envase';

    onUpdateState((prev) => ({
      ...prev,
      cashMovements: [
        {
          id: `cm_${Date.now()}`,
          sessionId: activeSession.id,
          createdAt: new Date().toISOString(),
          direction: 'egreso',
          origin: outflowOrigin,
          method: outflowMethod,
          amount: round2(amt),
          description: outflowDesc.trim(),
          isCustodyDeposit: isCustody,
        },
        ...prev.cashMovements,
      ],
    }));
    setOutflowAmount('');
    setOutflowDesc('');
  };

  const handleCloseArqueo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const realCounted = Math.max(0, Number(countedCash) || 0);
    const expected = summary.totalCashInDrawer;
    const diff = round2(realCounted - expected);

    onUpdateState((prev) => ({
      ...prev,
      cashSessions: prev.cashSessions.map((s) =>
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
    }));
    setShowArqueoModal(false);
    setCountedCash('');
    setCloseNotes('');
  };

  const sessionMovements = activeSession
    ? state.cashMovements.filter((m) => m.sessionId === activeSession.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Control de Caja y Arqueo
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Separación estricta entre efectivo propio del negocio y garantías de envases en custodia
          </p>
        </div>

        {activeSession && (
          <button
            type="button"
            onClick={() => {
              setCountedCash(summary.totalCashInDrawer.toFixed(2));
              setShowArqueoModal(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium whitespace-nowrap"
          >
            <Calculator className="w-4 h-4" />
            <span>Cerrar / Arqueo de Caja</span>
          </button>
        )}
      </div>

      {!activeSession ? (
        <form
          onSubmit={handleOpenCash}
          className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 max-w-lg space-y-4"
        >
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            <h3 className="text-lg font-semibold font-display">Caja cerrada — Abrir turno</h3>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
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
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-base"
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
              className="w-full px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
          >
            Abrir Caja
          </button>
        </form>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-1.5">
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Efectivo total esperado en cajón
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50">
                {formatUSD(summary.totalCashInDrawer)}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                Base {formatUSD(summary.openingAmount)} · Propio {formatUSD(summary.ownCashInDrawer)}
              </p>
            </div>

            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-1.5">
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Depósitos de envases (en custodia)
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                {formatUSD(summary.custodyDepositsInDrawer)}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                Recibidos {formatUSD(summary.depositsReceivedCash)} · Devueltos {formatUSD(summary.depositsReturnedCash)}
              </p>
            </div>

            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-1.5">
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Ingresos por origen (efectivo)
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-green-700 dark:text-green-400">
                {formatUSD(summary.salesCash + summary.fiadoCollectionsCash)}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                Contado {formatUSD(summary.salesCash)} · Abonos fiados {formatUSD(summary.fiadoCollectionsCash)}
              </p>
            </div>

            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-1.5">
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Banco y Tarjetas del turno
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50">
                {formatUSD(summary.totalTransfers + summary.totalCards)}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                Transferencias {formatUSD(summary.totalTransfers)} · Tarjeta {formatUSD(summary.totalCards)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleManualOutflow}
              className="lg:col-span-4 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <PlusCircle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <h3 className="text-base font-semibold font-display">Registrar Salida Manual</h3>
              </div>

              <div>
                <label htmlFor="outflow-origin" className="block text-xs font-medium mb-1">
                  Motivo de salida
                </label>
                <select
                  id="outflow-origin"
                  value={outflowOrigin}
                  onChange={(e) => setOutflowOrigin(e.target.value as CashOrigin)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                >
                  <option value="gasto_menor">Gasto menor (hielo, limpieza, fundas)</option>
                  <option value="pago_proveedor">Pago o abono a proveedor</option>
                  <option value="devolucion_envase">Devolución depósito de envase</option>
                  <option value="retiro_dueno">Retiro personal del dueño</option>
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
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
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
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                  />
                </div>
              </div>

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
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                Registrar Salida
              </button>
            </form>

            <div className="lg:col-span-8 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
                <h3 className="text-base font-semibold font-display">
                  Movimientos del Turno Actual
                </h3>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  Apertura: {formatDateTime(activeSession.openedAt)}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
                    <tr>
                      <th className="text-left px-4 py-3 font-medium">Hora</th>
                      <th className="text-left px-4 py-3 font-medium">Concepto</th>
                      <th className="text-left px-4 py-3 font-medium">Método · Origen</th>
                      <th className="text-right px-4 py-3 font-medium">Monto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {sessionMovements.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-xs text-stone-500">
                          Aún no hay movimientos en esta sesión.
                        </td>
                      </tr>
                    ) : (
                      sessionMovements.map((m) => (
                        <tr key={m.id}>
                          <td className="px-4 py-3 text-xs text-stone-500 font-mono whitespace-nowrap">
                            {new Date(m.createdAt).toLocaleTimeString('es-EC', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="px-4 py-3 text-xs text-stone-800 dark:text-stone-200">
                            {m.description}
                            {m.isCustodyDeposit && (
                              <span className="ml-1.5 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                                · Custodia envase
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-stone-500 dark:text-stone-400">
                            {m.method === 'efectivo'
                              ? 'Efectivo'
                              : m.method === 'transferencia'
                                ? 'Transferencia'
                                : 'Tarjeta'}{' '}
                            ·{' '}
                            {m.origin === 'venta_contado'
                              ? 'Venta contado'
                              : m.origin === 'abono_fiado'
                                ? 'Abono fiado'
                                : m.origin === 'deposito_envase'
                                  ? 'Depósito envase'
                                  : m.origin === 'pago_proveedor'
                                    ? 'Pago proveedor'
                                    : m.origin === 'devolucion_envase'
                                      ? 'Devolución envase'
                                      : m.origin === 'gasto_menor'
                                        ? 'Gasto menor'
                                        : m.origin === 'retiro_dueno'
                                          ? 'Retiro dueño'
                                          : 'Anulación'}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              m.direction === 'ingreso'
                                ? 'text-green-700 dark:text-green-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1">
                              {m.direction === 'ingreso' ? (
                                <ArrowUpCircle className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowDownCircle className="w-3.5 h-3.5" />
                              )}
                              {m.direction === 'ingreso' ? '+' : '-'}
                              {formatUSD(m.amount)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Closure History */}
      <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800">
          <h3 className="text-base font-semibold font-display">Historial de Arqueos y Cierres</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Apertura / Cierre</th>
                <th className="text-right px-4 py-3 font-medium">Base</th>
                <th className="text-right px-4 py-3 font-medium">Esperado</th>
                <th className="text-right px-4 py-3 font-medium">Contado real</th>
                <th className="text-right px-4 py-3 font-medium">Diferencia</th>
                <th className="text-right px-4 py-3 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {state.cashSessions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-stone-500">
                    Aún no has abierto ninguna sesión de caja.
                  </td>
                </tr>
              ) : (
                state.cashSessions.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-stone-900 dark:text-stone-100">
                        {formatDateTime(s.openedAt)}
                      </p>
                      {s.closedAt && (
                        <p className="text-stone-500 dark:text-stone-400">
                          Cerrada: {formatDateTime(s.closedAt)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                      {formatUSD(s.openingAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                      {typeof s.expectedCash === 'number'
                        ? formatUSD(s.expectedCash)
                        : formatUSD(summary.totalCashInDrawer)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                      {typeof s.countedCash === 'number' ? formatUSD(s.countedCash) : '—'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums text-xs font-semibold ${
                        typeof s.difference !== 'number'
                          ? 'text-stone-400'
                          : s.difference === 0
                            ? 'text-green-700 dark:text-green-400'
                            : s.difference > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {typeof s.difference === 'number'
                        ? s.difference === 0
                          ? '$0.00 (Cuadrado)'
                          : `${s.difference > 0 ? 'Sobrante +' : 'Faltante '}${formatUSD(s.difference)}`
                        : 'En curso'}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-medium">
                      {s.status === 'abierta' ? 'Abierta' : 'Cerrada'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Arqueo Modal */}
      {showArqueoModal && activeSession && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCloseArqueo}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">Cierre y Arqueo de Caja</h3>
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span>Efectivo propio esperado:</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatUSD(summary.ownCashInDrawer)}
                </span>
              </div>
              <div className="flex justify-between text-amber-700 dark:text-amber-400">
                <span>Depósitos de envases en custodia:</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatUSD(summary.custodyDepositsInDrawer)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold border-t border-stone-200 dark:border-stone-800 pt-1.5">
                <span>Total efectivo esperado en cajón:</span>
                <span className="font-mono tabular-nums">
                  {formatUSD(summary.totalCashInDrawer)}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="arqueo-counted" className="block text-xs font-semibold mb-1">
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
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-base"
              />
            </div>

            {countedCash !== '' && (
              <div className="text-xs font-medium">
                Diferencia:{' '}
                <span
                  className={`font-mono font-bold ${
                    round2(Number(countedCash) - summary.totalCashInDrawer) === 0
                      ? 'text-green-700 dark:text-green-400'
                      : 'text-amber-700 dark:text-amber-400'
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
                className="w-full px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowArqueoModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Guardar Arqueo</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
