import React, { useState } from 'react';
import { Wallet, X } from 'lucide-react';
import type { AppState, CashSession } from '../types/domain';
import { computeCashRegisterSummary, formatDateTime, formatUSD, round2 } from '../utils/accounting';
import { getLocalTodayKey, resetTableCustomerNamesForNewDay } from '../services/storage';
import { useUiFeedback } from './ToastContext';

interface QuickCashModalProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onClose: () => void;
}

export function QuickCashModal({ state, onUpdateState, onClose }: QuickCashModalProps) {
  const { showToast } = useUiFeedback();
  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const summary = computeCashRegisterSummary(activeSession, state.cashMovements);

  const [openingInput, setOpeningInput] = useState('0');
  const [countedInput, setCountedInput] = useState(
    activeSession ? String(summary.ownCashInDrawer.toFixed(2)) : '0',
  );
  const [notes, setNotes] = useState('');

  const handleOpen = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = round2(Math.max(0, Number(openingInput) || 0));
    const now = new Date().toISOString();
    const todayKey = getLocalTodayKey();
    const newSession: CashSession = {
      id: `cash_ses_${Date.now()}`,
      openedAt: now,
      openingAmount: amount,
      status: 'abierta',
      notes: notes.trim() || undefined,
    };

    onUpdateState((prev) => {
      const cleaned = resetTableCustomerNamesForNewDay(prev, todayKey).state;
      return {
        ...cleaned,
        config: {
          ...cleaned.config,
          lastOperationDate: todayKey,
        },
        cashSessions: [newSession, ...cleaned.cashSessions],
      };
    });
    showToast(`Caja abierta con ${formatUSD(amount)}`);
    onClose();
  };

  const handleClose = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const counted = round2(Math.max(0, Number(countedInput) || 0));
    const expected = summary.ownCashInDrawer;
    const diff = round2(counted - expected);
    const now = new Date().toISOString();
    const todayKey = getLocalTodayKey();

    onUpdateState((prev) => {
      // Auto-clear leftover customer names on empty tables when closing daily cash register
      const cleanedTables = prev.tables.map((t) =>
        t.items.length === 0 && (t.customerName || t.customerId)
          ? { ...t, customerName: '', customerId: '', status: 'libre' as const }
          : t,
      );
      return {
        ...prev,
        config: { ...prev.config, lastOperationDate: todayKey },
        tables: cleanedTables,
        cashSessions: prev.cashSessions.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                status: 'cerrada' as const,
                closedAt: now,
                expectedCash: expected,
                countedCash: counted,
                difference: diff,
                notes: notes.trim() || s.notes,
              }
            : s,
        ),
      };
    });
    showToast(
      diff === 0
        ? 'Caja cerrada · Cuadra exacto'
        : diff > 0
          ? `Caja cerrada · Sobra ${formatUSD(diff)}`
          : `Caja cerrada · Falta ${formatUSD(Math.abs(diff))}`,
    );
    onClose();
  };

  const liveCounted = round2(Number(countedInput) || 0);
  const liveDiff = round2(liveCounted - summary.ownCashInDrawer);

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={activeSession ? 'Cerrar Caja y Arqueo' : 'Abrir Caja del Día'}
        className="surface-card rounded-2xl max-w-md w-full overflow-hidden border border-[#D4AF37]/30"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[#E5DFD2] dark:border-[#D4AF37]/15 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#9A6B12] dark:text-[#F5D77F]">
              <Wallet className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold font-display text-[#161618] dark:text-[#F6F4EE]">
                {activeSession ? 'Arqueo y Cierre de Caja' : 'Apertura de Caja'}
              </h3>
              <p className="text-[11px] text-[#71717A] dark:text-[#A8A398]">
                {activeSession
                  ? `Abierta: ${formatDateTime(activeSession.openedAt)}`
                  : 'Define el fondo inicial en efectivo'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="p-1.5 rounded-lg text-[#71717A] hover:text-[#161618] dark:hover:text-[#F6F4EE]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!activeSession ? (
          <form onSubmit={handleOpen} className="p-5 space-y-4">
            <div>
              <label
                htmlFor="quick-cash-opening"
                className="block text-xs font-medium text-[#52525B] dark:text-[#B8B4A8] mb-1.5"
              >
                Fondo inicial en efectivo (USD)
              </label>
              <input
                id="quick-cash-opening"
                type="number"
                step="0.01"
                min="0"
                autoFocus
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-lg font-mono font-semibold text-[#161618] dark:text-[#F5D77F] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#B8B4A8] mb-1.5">
                Nota de apertura (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej: Sencillo en monedas y billetes de $5"
                className="w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-xs text-[#161618] dark:text-[#F6F4EE] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="btn-tactile px-4 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs font-medium text-[#52525B] dark:text-[#D6D3C9]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn-primary px-5 py-2 rounded-lg text-xs font-semibold"
              >
                Abrir Caja
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleClose} className="p-5 space-y-4">
            <div className="p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#0D0D11] border border-[#E5DFD2] dark:border-[#D4AF37]/15 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#52525B] dark:text-[#A8A398]">Fondo inicial</span>
                <span className="font-mono tabular-nums font-medium">{formatUSD(summary.openingAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#52525B] dark:text-[#A8A398]">+ Ventas en efectivo</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  +{formatUSD(summary.salesCash)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#52525B] dark:text-[#A8A398]">+ Abonos fiados en efectivo</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  +{formatUSD(summary.fiadoCollectionsCash)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#52525B] dark:text-[#A8A398]">- Gastos / salidas en efectivo</span>
                <span className="font-mono tabular-nums text-red-600 dark:text-red-400">
                  -{formatUSD(summary.outflowsOwnCash)}
                </span>
              </div>
              <div className="pt-2 border-t border-[#E5DFD2] dark:border-[#D4AF37]/20 flex justify-between font-semibold text-sm">
                <span>Efectivo Esperado</span>
                <span className="font-mono tabular-nums text-[#9A6B12] dark:text-[#F5D77F]">
                  {formatUSD(summary.ownCashInDrawer)}
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="quick-cash-counted"
                className="block text-xs font-medium text-[#52525B] dark:text-[#B8B4A8] mb-1.5"
              >
                Cuánto efectivo contaste ($)
              </label>
              <input
                id="quick-cash-counted"
                type="number"
                step="0.01"
                min="0"
                autoFocus
                value={countedInput}
                onChange={(e) => setCountedInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#C89F46]/30 bg-white dark:bg-[#0A0C10] text-xl font-mono font-bold text-[#181512] dark:text-[#F6F2E8] focus:outline-none focus:border-[#C89F46]"
              />
              <p
                className={`mt-2 text-sm font-bold font-mono tabular-nums ${
                  liveDiff === 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : liveDiff > 0
                      ? 'text-[#8A5E14] dark:text-[#F1D99A]'
                      : 'text-red-600 dark:text-red-400'
                }`}
              >
                {liveDiff === 0
                  ? 'Cuadra exacto'
                  : liveDiff > 0
                    ? `Sobra ${formatUSD(liveDiff)}`
                    : `Falta ${formatUSD(Math.abs(liveDiff))}`}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#B8B4A8] mb-1.5">
                Observación de cierre (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej: Retiro del día guardado en sobre"
                className="w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-xs text-[#161618] dark:text-[#F6F4EE] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="btn-tactile px-4 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs font-medium text-[#52525B] dark:text-[#D6D3C9]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn-primary px-5 py-2 rounded-lg text-xs font-semibold"
              >
                Cerrar Caja
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
