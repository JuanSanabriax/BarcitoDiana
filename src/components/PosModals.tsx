import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Minus,
  Plus,
  Printer,
  Scissors,
  Users,
  X,
} from 'lucide-react';
import type {
  Customer,
  RestaurantTable,
  StoreConfig,
  TableZone,
} from '../types/domain';
import { useMediaUrl } from '../services/mediaStore';
import { computeSaleTotals, formatUSD } from '../utils/accounting';
import { buildPreAccountText, formatOpenedClock } from '../utils/posHelpers';

interface OpenTableModalProps {
  mode: 'create' | 'edit';
  initialTable?: RestaurantTable | null;
  zones: TableZone[];
  customers: Customer[];
  suggestedName: string;
  onSave: (payload: {
    customerName: string;
    customerId: string;
    tableName: string;
    zoneId: string;
  }) => void;
  onClose: () => void;
}

const QUICK_LOCATIONS = ['Mesa 1', 'Mesa 2', 'Mesa 3', 'Mesa 4', 'Barra', 'Terraza', 'VIP'];

export function OpenTableModal({
  mode,
  initialTable,
  zones,
  customers,
  suggestedName,
  onSave,
  onClose,
}: OpenTableModalProps) {
  const [customerName, setCustomerName] = useState(initialTable?.customerName || '');
  const [customerId, setCustomerId] = useState(initialTable?.customerId || '');
  const [tableName, setTableName] = useState(initialTable?.name || suggestedName);
  const [zoneId, setZoneId] = useState(
    initialTable?.zoneId || zones[0]?.id || 'zone_salon',
  );
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCustomer = customerName.trim();
    const cleanLocation = tableName.trim();
    if (!cleanCustomer) {
      setError('Escribe el nombre del cliente para abrir la mesa.');
      return;
    }
    if (!cleanLocation) {
      setError('Indica el número de mesa o zona.');
      return;
    }
    setError('');
    // Auto-link existing customer by exact name if not explicitly selected
    let resolvedCustomerId = customerId;
    if (!resolvedCustomerId) {
      const match = customers.find(
        (c) => c.name.trim().toLowerCase() === cleanCustomer.toLowerCase(),
      );
      if (match) resolvedCustomerId = match.id;
    }
    onSave({
      customerName: cleanCustomer,
      customerId: resolvedCustomerId,
      tableName: cleanLocation,
      zoneId,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'create' ? 'Nueva Mesa' : 'Editar Mesa'}
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="surface-card rounded-t-3xl sm:rounded-2xl max-w-md w-full overflow-hidden border border-[#C89F46]/35 pb-safe"
      >
        <div className="px-5 py-4 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold font-display text-[#181512] dark:text-[#F6F2E8]">
              {mode === 'create' ? 'Nueva Mesa' : 'Editar Mesa'}
            </h3>
            <p className="text-xs text-[#6D6557] dark:text-[#ACA391]">
              Cada cuenta requiere nombre del cliente y ubicación.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="btn-tactile min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#6D6557] dark:text-[#ACA391] hover:text-[#181512] dark:hover:text-[#F6F2E8]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="pos-table-customer"
              className="block text-xs font-semibold text-[#2D2820] dark:text-[#EAE4D6]"
            >
              Nombre del cliente <span className="text-red-500">*</span>
            </label>
            <input
              id="pos-table-customer"
              type="text"
              autoFocus
              list="pos-known-customers"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value);
                setCustomerId('');
                if (error) setError('');
              }}
              placeholder="Ej. Carlos Pérez"
              className="w-full px-3.5 py-3 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#0D0F14] text-base sm:text-sm text-[#181512] dark:text-[#F6F2E8] focus:outline-none focus:border-[#C89F46]"
            />
            {customers.length > 0 && (
              <datalist id="pos-known-customers">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="pos-table-location"
              className="block text-xs font-semibold text-[#2D2820] dark:text-[#EAE4D6]"
            >
              Número de mesa o zona <span className="text-red-500">*</span>
            </label>
            <input
              id="pos-table-location"
              type="text"
              value={tableName}
              onChange={(e) => {
                setTableName(e.target.value);
                if (error) setError('');
              }}
              placeholder="Ej. Mesa 4, Barra, Terraza"
              className="w-full px-3.5 py-3 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#0D0F14] text-base sm:text-sm text-[#181512] dark:text-[#F6F2E8] focus:outline-none focus:border-[#C89F46]"
            />
            <div className="flex flex-wrap gap-2">
              {QUICK_LOCATIONS.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => {
                    setTableName(loc);
                    if (loc === 'Barra') {
                      const zBarra = zones.find((z) => z.name.toLowerCase().includes('barra'));
                      if (zBarra) setZoneId(zBarra.id);
                    } else if (loc === 'Terraza') {
                      const zTer = zones.find((z) => z.name.toLowerCase().includes('terraza'));
                      if (zTer) setZoneId(zTer.id);
                    }
                    if (error) setError('');
                  }}
                  className={`btn-tactile min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                    tableName === loc
                      ? 'bg-[#C89F46]/20 border-[#C89F46] text-[#8A5E14] dark:text-[#F1D99A]'
                      : 'border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.04] text-[#5A5246] dark:text-[#CFC6B4]'
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="pos-table-zone"
              className="block text-xs font-semibold text-[#2D2820] dark:text-[#EAE4D6]"
            >
              Área del local
            </label>
            <select
              id="pos-table-zone"
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#0D0F14] text-sm text-[#181512] dark:text-[#F6F2E8] focus:outline-none focus:border-[#C89F46]"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-black/10 dark:border-white/10 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile min-h-[46px] px-4 py-2.5 rounded-xl border border-black/12 dark:border-white/15 text-sm sm:text-xs font-semibold text-[#5A5246] dark:text-[#D9D1C1]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="btn-primary min-h-[46px] flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm sm:text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>{mode === 'create' ? 'Abrir Mesa' : 'Guardar Cambios'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

interface PreAccountModalProps {
  table: RestaurantTable;
  config: StoreConfig;
  onClose: () => void;
}

export function PreAccountModal({ table, config, onClose }: PreAccountModalProps) {
  const [copied, setCopied] = useState(false);
  const logoSrc = useMediaUrl(config.logoMediaId);
  const totals = computeSaleTotals(table.items, table.discount || 0);
  const grossSubtotal = totals.subtotal + totals.taxTotal;

  const handleCopy = async () => {
    const text = buildPreAccountText({
      businessName: config.businessName,
      tableName: table.name,
      customerName: table.customerName || 'Sin nombre',
      openedAt: table.openedAt,
      items: table.items,
      subtotal: grossSubtotal,
      discount: table.discount || 0,
      total: totals.total,
      formatMoney: formatUSD,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pre-cuenta"
        onClick={(e) => e.stopPropagation()}
        className="surface-card rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden border border-[#C89F46]/35"
      >
        <div className="px-5 py-3.5 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold font-display">Pre-cuenta</h3>
            <p className="text-xs text-[#6D6557] dark:text-[#ACA391]">
              {table.name} · {table.customerName || 'Cliente'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar pre-cuenta"
            className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#6D6557] dark:text-[#ACA391]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-[#F3EFE7] dark:bg-[#0B0D11]">
          <div
            id="printable-receipt"
            className="mx-auto max-w-[320px] bg-white text-[#181512] p-4 rounded-xl border border-black/10 font-mono text-xs space-y-2.5 shadow-sm"
          >
            <div className="text-center border-b border-dashed border-zinc-300 pb-2.5 space-y-0.5">
              {logoSrc && (
                <img
                  src={logoSrc}
                  alt={config.businessName}
                  className="w-10 h-10 mx-auto object-contain mb-1"
                />
              )}
              <p className="text-sm font-bold">{config.businessName}</p>
              {config.ruc && <p className="text-[11px] text-zinc-600">RUC: {config.ruc}</p>}
              <p className="text-[11px] font-bold tracking-wider pt-1">
                PRE-CUENTA
              </p>
            </div>

            <div className="text-[11px] space-y-0.5 border-b border-dashed border-zinc-300 pb-2">
              <p>Mesa: {table.name}</p>
              <p>Cliente: {table.customerName || 'Sin nombre'}</p>
              <p>Apertura: {formatOpenedClock(table.openedAt)}</p>
            </div>

            <div className="space-y-1.5 border-b border-dashed border-zinc-300 pb-2">
              {table.items.length === 0 ? (
                <p className="text-center text-zinc-500 py-2">Sin consumos registrados.</p>
              ) : (
                table.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{item.name}</p>
                      <p className="text-[10px] text-zinc-500">
                        {item.quantity} x {formatUSD(item.unitPrice)}
                      </p>
                    </div>
                    <span className="tabular-nums shrink-0 font-semibold">
                      {formatUSD(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span className="tabular-nums">{formatUSD(grossSubtotal)}</span>
              </div>
              {(table.discount || 0) > 0 && (
                <div className="flex justify-between">
                  <span>Descuento:</span>
                  <span className="tabular-nums">-{formatUSD(table.discount || 0)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-zinc-300">
                <span>TOTAL:</span>
                <span className="tabular-nums">{formatUSD(totals.total)}</span>
              </div>
            </div>

            <p className="text-center text-[10px] text-zinc-500 pt-2 border-t border-dashed border-zinc-300">
              Documento informativo · No es comprobante de venta
            </p>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-black/10 dark:border-white/10 flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="btn-tactile flex-1 py-2.5 px-3 rounded-xl border border-black/12 dark:border-white/15 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copiado' : 'Copiar resumen'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-primary flex-1 py-2.5 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface SplitAccountModalProps {
  table: RestaurantTable;
  onConfirmSplit: (selectedQuantities: Record<string, number>, newCustomerName: string, newTableName: string) => void;
  onClose: () => void;
}

export function SplitAccountModal({ table, onConfirmSplit, onClose }: SplitAccountModalProps) {
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newTableName, setNewTableName] = useState(`${table.name} (2)`);
  const [error, setError] = useState('');

  const { movedTotal, movedUnits, remainingUnits } = useMemo(() => {
    let mTotal = 0;
    let mUnits = 0;
    let rUnits = 0;
    for (const item of table.items) {
      const qty = Math.min(Math.max(0, selected[item.id] || 0), item.quantity);
      mUnits += qty;
      rUnits += item.quantity - qty;
      mTotal += qty * item.unitPrice;
    }
    return { movedTotal: mTotal, movedUnits: mUnits, remainingUnits: rUnits };
  }, [table.items, selected]);

  const adjustItem = (itemId: string, maxQty: number, delta: number) => {
    setError('');
    setSelected((prev) => {
      const next = Math.min(maxQty, Math.max(0, (prev[itemId] || 0) + delta));
      return { ...prev, [itemId]: next };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (movedUnits === 0 || remainingUnits === 0) {
      setError('Selecciona algunos productos (dejando al menos uno en la cuenta original).');
      return;
    }
    onConfirmSplit(
      selected,
      newCustomerName.trim() || `${table.customerName || 'Cliente'} (Parte 2)`,
      newTableName.trim() || `${table.name} (2)`,
    );
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Dividir cuenta"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="surface-card rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[90dvh] flex flex-col overflow-hidden border border-[#C89F46]/35 pb-safe"
      >
        <div className="px-5 py-4 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Scissors className="w-4 h-4 text-[#C89F46] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold font-display">Dividir cuenta</h3>
              <p className="text-xs text-[#6D6557] dark:text-[#ACA391] truncate">
                {table.name} · {table.customerName || 'Cliente'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar división"
            className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[#6D6557] dark:text-[#ACA391]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Cliente (nueva cuenta)</label>
              <input
                type="text"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder="Ej. María Gómez"
                className="w-full px-3 py-2 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#0D0F14] text-xs focus:outline-none focus:border-[#C89F46]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Etiqueta de mesa</label>
              <input
                type="text"
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#0D0F14] text-xs focus:outline-none focus:border-[#C89F46]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#6D6557] dark:text-[#ACA391]">
              Elige cuántas unidades pasan a la nueva cuenta:
            </p>
            {table.items.map((item) => {
              const movedQty = selected[item.id] || 0;
              return (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/8 dark:border-white/8 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{item.name}</p>
                    <p className="text-[11px] font-mono text-[#6D6557] dark:text-[#ACA391] tabular-nums">
                      {formatUSD(item.unitPrice)} c/u · en mesa: {item.quantity}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => adjustItem(item.id, item.quantity, -1)}
                      aria-label={`Quitar ${item.name} de división`}
                      className="btn-tactile w-11 h-11 sm:w-9 sm:h-9 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#1A1D24] flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-7 text-center text-sm font-mono tabular-nums font-bold">
                      {movedQty}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustItem(item.id, item.quantity, 1)}
                      aria-label={`Sumar ${item.name} a división`}
                      className="btn-tactile w-11 h-11 sm:w-9 sm:h-9 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#1A1D24] flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {error && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-black/10 dark:border-white/10 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#6D6557] dark:text-[#ACA391] inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              Nueva cuenta ({movedUnits} u.)
            </span>
            <span className="font-mono font-bold tabular-nums text-[#8A5E14] dark:text-[#F1D99A]">
              {formatUSD(movedTotal)}
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile flex-1 py-2.5 rounded-xl border border-black/12 dark:border-white/15 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn-primary flex-1 py-2.5 rounded-xl text-xs font-bold"
            >
              Separar Cuenta
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
