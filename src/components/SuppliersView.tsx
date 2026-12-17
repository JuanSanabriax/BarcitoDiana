import React, { useMemo, useState } from 'react';
import {
  Building2,
  CreditCard,
  Edit3,
  MessageCircle,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppState,
  ModuleId,
  PaymentMethod,
  Supplier,
} from '../types/domain';
import {
  appendAuditLog,
  formatUSD,
  resolveBusinessBankNames,
  round2,
} from '../utils/accounting';
import { DataTableShell, type TableColumn } from './DataTableShell';
import { ImagePickerField } from './ImagePickerField';
import { useUiFeedback } from './ToastContext';

interface SuppliersViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onNavigate?: (module: ModuleId) => void;
}

export function SuppliersView({ state, onUpdateState, onNavigate }: SuppliersViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const [search, setSearch] = useState('');
  const [debtFilter, setDebtFilter] = useState<'all' | 'with_debt'>('all');

  const businessBanks = useMemo(
    () => resolveBusinessBankNames(state),
    [state.config.bankAccounts],
  );

  // Create / Edit supplier modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supTradeName, setSupTradeName] = useState('');
  const [supLegalName, setSupLegalName] = useState('');
  const [supRuc, setSupRuc] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supProducts, setSupProducts] = useState('');
  const [supCreditDays, setSupCreditDays] = useState('15');
  const [supNotes, setSupNotes] = useState('');

  // Pay supplier modal
  const [paySupTarget, setPaySupTarget] = useState<Supplier | null>(null);
  const [paySupAmount, setPaySupAmount] = useState('');
  const [paySupMethod, setPaySupMethod] = useState<PaymentMethod>('efectivo');
  const [paySupBank, setPaySupBank] = useState(businessBanks[0] || 'Banco Pichincha');
  const [paySupRef, setPaySupRef] = useState('');
  const [paySupMediaId, setPaySupMediaId] = useState<string | undefined>(undefined);

  const totalPayables = round2(state.suppliers.reduce((acc, s) => acc + s.balance, 0));
  const avgCreditDays =
    state.suppliers.length > 0
      ? Math.round(
          state.suppliers.reduce((acc, s) => acc + (s.creditDays ?? 0), 0) /
            state.suppliers.length,
        )
      : 0;
  const suppliersWithBalance = state.suppliers.filter((s) => s.balance > 0).length;

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.suppliers.filter((s) => {
      if (debtFilter === 'with_debt' && s.balance <= 0) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.ruc || '').toLowerCase().includes(q) ||
        (s.contactPerson || '').toLowerCase().includes(q) ||
        (s.suppliedProducts || '').toLowerCase().includes(q)
      );
    });
  }, [state.suppliers, search, debtFilter]);

  const openNewSupplierModal = () => {
    setEditingSup(null);
    setSupName('');
    setSupTradeName('');
    setSupLegalName('');
    setSupRuc('');
    setSupContact('');
    setSupPhone('');
    setSupEmail('');
    setSupAddress('');
    setSupProducts('');
    setSupCreditDays('15');
    setSupNotes('');
    setSupModalOpen(true);
  };

  const openEditSupplierModal = (sup: Supplier) => {
    setEditingSup(sup);
    setSupName(sup.name);
    setSupTradeName(sup.tradeName || sup.name);
    setSupLegalName(sup.legalName || '');
    setSupRuc(sup.ruc);
    setSupContact(sup.contactPerson || '');
    setSupPhone(sup.phone);
    setSupEmail(sup.email || '');
    setSupAddress(sup.address || '');
    setSupProducts(sup.suppliedProducts || '');
    setSupCreditDays(String(sup.creditDays ?? 15));
    setSupNotes(sup.notes || '');
    setSupModalOpen(true);
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    const id = editingSup ? editingSup.id : `sup_${Date.now()}`;
    const payload: Supplier = {
      id,
      name: supName.trim(),
      tradeName: supTradeName.trim() || supName.trim(),
      legalName: supLegalName.trim(),
      ruc: supRuc.trim(),
      contactPerson: supContact.trim(),
      phone: supPhone.trim(),
      email: supEmail.trim(),
      address: supAddress.trim(),
      suppliedProducts: supProducts.trim(),
      creditDays: Math.max(0, Number(supCreditDays) || 0),
      balance: editingSup ? editingSup.balance : 0,
      notes: supNotes.trim(),
      active: editingSup?.active ?? true,
    };

    onUpdateState((prev) => {
      const exists = prev.suppliers.some((s) => s.id === id);
      return appendAuditLog(
        {
          ...prev,
          suppliers: exists
            ? prev.suppliers.map((s) => (s.id === id ? payload : s))
            : [...prev.suppliers, payload],
        },
        {
          action: exists ? 'editar' : 'crear',
          entity: 'Proveedor',
          detail: `${exists ? 'Actualizado' : 'Creado'} proveedor "${payload.name}"`,
        },
      );
    });
    showToast(editingSup ? 'Proveedor actualizado' : 'Proveedor guardado', 'success');
    setSupModalOpen(false);
  };

  const handleDeleteSupplier = async (sup: Supplier) => {
    const ok = await confirm({
      title: `Eliminar proveedor "${sup.name}"`,
      message:
        sup.balance > 0
          ? `Este proveedor tiene un saldo pendiente de ${formatUSD(sup.balance)}. Si lo eliminas desaparecerá de tus cuentas por pagar.`
          : 'Se eliminará este proveedor del directorio (las compras pasadas conservan el nombre en el historial).',
      confirmLabel: 'Eliminar proveedor',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          suppliers: prev.suppliers.filter((s) => s.id !== sup.id),
        },
        {
          action: 'eliminar',
          entity: 'Proveedor',
          detail: `Eliminado proveedor "${sup.name}"`,
        },
      ),
    );
    showToast(`Proveedor "${sup.name}" eliminado`, 'info');
  };

  const handlePaySupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupTarget) return;
    const amt = Math.min(paySupTarget.balance, Math.max(0, Number(paySupAmount) || 0));
    if (amt <= 0) return;

    const now = new Date().toISOString();
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          suppliers: prev.suppliers.map((s) =>
            s.id === paySupTarget.id
              ? { ...s, balance: round2(Math.max(0, s.balance - amt)) }
              : s,
          ),
          purchasePayments: [
            {
              id: `ppay_${Date.now()}`,
              purchaseId: '',
              supplierId: paySupTarget.id,
              createdAt: now,
              amount: round2(amt),
              method: paySupMethod,
              notes: `Abono a ${paySupTarget.name}`,
              ...(paySupMethod === 'transferencia'
                ? {
                    bankName: paySupBank,
                    transferRef: paySupRef.trim(),
                    transferMediaId: paySupMediaId,
                    transferStatus: 'verificado' as const,
                  }
                : {}),
            },
            ...prev.purchasePayments,
          ],
          cashMovements: [
            {
              id: `cm_sup_${Date.now()}`,
              sessionId,
              createdAt: now,
              direction: 'egreso',
              origin: 'pago_proveedor',
              method: paySupMethod,
              amount: round2(amt),
              description: `Abono proveedor · ${paySupTarget.name}`,
              isCustodyDeposit: false,
              refId: paySupTarget.id,
              ...(paySupMethod === 'transferencia'
                ? {
                    bankName: paySupBank,
                    transferRef: paySupRef.trim(),
                    transferMediaId: paySupMediaId,
                    transferStatus: 'verificado' as const,
                  }
                : {}),
            },
            ...prev.cashMovements,
          ],
        },
        {
          action: 'cobrar',
          entity: 'Pago a Proveedor',
          detail: `Abono a ${paySupTarget.name}: ${formatUSD(amt)} (${paySupMethod})`,
        },
      ),
    );

    showToast(`Abono registrado a ${paySupTarget.name}`, 'success');
    setPaySupTarget(null);
    setPaySupAmount('');
    setPaySupRef('');
    setPaySupMediaId(undefined);
  };

  const buildWhatsAppLink = (phone: string) => {
    const clean = phone.replace(/\D/g, '');
    if (!clean) return null;
    const intl = clean.startsWith('0') && clean.length === 10 ? `593${clean.slice(1)}` : clean;
    return `https://wa.me/${intl}`;
  };

  const columns: TableColumn<Supplier>[] = [
    {
      key: 'name',
      header: 'Proveedor',
      sortValue: (s) => s.name,
      render: (s) => (
        <div className="min-w-[180px]">
          <p className="font-medium text-[#18181B] dark:text-[#FAFAFA]">{s.name}</p>
          <p className="text-[11px] font-mono text-[#71717A] dark:text-[#A1A1AA]">
            RUC {s.ruc || 'S/N'}
            {s.suppliedProducts ? ` · ${s.suppliedProducts}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contacto / Teléfono',
      render: (s) => (
        <div className="text-xs">
          <p className="text-[#18181B] dark:text-[#FAFAFA]">{s.contactPerson || '—'}</p>
          <p className="text-[11px] font-mono text-[#71717A] dark:text-[#A1A1AA]">
            {s.phone || 'Sin teléfono'}
          </p>
        </div>
      ),
    },
    {
      key: 'creditDays',
      header: 'Crédito',
      align: 'right',
      sortValue: (s) => s.creditDays ?? 0,
      render: (s) => (
        <span className="font-mono tabular-nums text-[#52525B] dark:text-[#A1A1AA]">
          {s.creditDays ?? 0} d
        </span>
      ),
    },
    {
      key: 'balance',
      header: 'Por pagar',
      align: 'right',
      sortValue: (s) => s.balance,
      render: (s) => (
        <span
          className={`font-mono tabular-nums font-semibold ${
            s.balance > 0
              ? 'text-red-700 dark:text-red-400'
              : 'text-[#71717A] dark:text-[#A1A1AA]'
          }`}
        >
          {formatUSD(s.balance)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      align: 'right',
      render: (sup) => {
        const waUrl = buildWhatsAppLink(sup.phone);
        return (
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            {sup.balance > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPaySupTarget(sup);
                  setPaySupAmount(sup.balance.toFixed(2));
                  setPaySupBank(businessBanks[0] || 'Banco Pichincha');
                }}
                className="px-2.5 py-1 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-[11px] font-medium inline-flex items-center gap-1"
              >
                <CreditCard className="w-3 h-3" />
                <span>Abonar</span>
              </button>
            )}
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`WhatsApp ${sup.name}`}
                className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-emerald-700 dark:text-emerald-400 hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] inline-flex"
              >
                <MessageCircle className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => openEditSupplierModal(sup)}
              aria-label={`Editar ${sup.name}`}
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] inline-flex"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleDeleteSupplier(sup)}
              aria-label={`Eliminar ${sup.name}`}
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
            Proveedores
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Directorio de distribuidores, días de crédito, cuentas por pagar y abonos bancarios
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#71717A]" />
              <span>Ir a Compras y Gastos</span>
            </button>
          )}
          <button
            type="button"
            onClick={openNewSupplierModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] dark:bg-[#B45309] dark:hover:bg-[#9A3412] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo Proveedor</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Total proveedores</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
            {state.suppliers.length}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            Con saldo pendiente: {suppliersWithBalance}
          </p>
        </div>

        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Por pagar total</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              totalPayables > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-[#18181B] dark:text-[#FAFAFA]'
            }`}
          >
            {formatUSD(totalPayables)}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            Abonos registrados: {state.purchasePayments.length}
          </p>
        </div>

        <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-1">
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">Crédito promedio</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
            {avgCreditDays} días
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            Plazo medio negociado
          </p>
        </div>
      </div>

      {/* Directory Table */}
      <DataTableShell
        rows={filteredSuppliers}
        columns={columns}
        rowKey={(s) => s.id}
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nombre, RUC, contacto o producto..."
        defaultSort={{ key: 'balance', dir: 'desc' }}
        emptyTitle={
          state.suppliers.length === 0
            ? 'Aún no tienes proveedores registrados'
            : 'Ningún proveedor coincide con tu búsqueda'
        }
        emptyDescription="Registra tus distribuidores de cerveza, licores, colas o hielo para controlar compras y cuentas por pagar."
        emptyAction={
          state.suppliers.length === 0
            ? { label: 'Agregar primer proveedor', onClick: openNewSupplierModal }
            : undefined
        }
        filterSlot={
          <div className="inline-flex items-center gap-1 p-0.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E]">
            <button
              type="button"
              onClick={() => setDebtFilter('all')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                debtFilter === 'all'
                  ? 'bg-white dark:bg-[#141416] text-[#18181B] dark:text-[#FAFAFA]'
                  : 'text-[#71717A]'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setDebtFilter('with_debt')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                debtFilter === 'with_debt'
                  ? 'bg-white dark:bg-[#141416] text-[#18181B] dark:text-[#FAFAFA]'
                  : 'text-[#71717A]'
              }`}
            >
              Con saldo ({suppliersWithBalance})
            </button>
          </div>
        }
      />

      {/* Pay Supplier Modal */}
      {paySupTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handlePaySupplier}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-sm w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <h3 className="text-base font-semibold font-display">Abonar a {paySupTarget.name}</h3>
              <button
                type="button"
                onClick={() => setPaySupTarget(null)}
                aria-label="Cerrar"
                className="p-1 rounded-md hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Saldo pendiente:{' '}
              <strong className="font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
                {formatUSD(paySupTarget.balance)}
              </strong>
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Monto ($)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={paySupTarget.balance}
                required
                value={paySupAmount}
                onChange={(e) => setPaySupAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Método de pago</label>
              <select
                value={paySupMethod}
                onChange={(e) => setPaySupMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
              >
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
              </select>
            </div>
            {paySupMethod === 'transferencia' && (
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={paySupBank}
                    onChange={(e) => setPaySupBank(e.target.value)}
                    className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs"
                  >
                    {businessBanks.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                    {paySupBank && !businessBanks.includes(paySupBank) && (
                      <option value={paySupBank}>{paySupBank}</option>
                    )}
                  </select>
                  <input
                    type="text"
                    value={paySupRef}
                    onChange={(e) => setPaySupRef(e.target.value)}
                    placeholder="Referencia"
                    className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs"
                  />
                </div>
                <ImagePickerField
                  label="Captura transferencia"
                  kind="transfer"
                  mediaId={paySupMediaId}
                  onChange={(next) => setPaySupMediaId(next.mediaId)}
                  compact
                />
              </div>
            )}
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPaySupTarget(null)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                Confirmar Abono
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Supplier Modal */}
      {supModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSupplier}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#9A3412]" />
                <h3 className="text-base font-semibold font-display">
                  {editingSup ? `Editar Proveedor · ${editingSup.name}` : 'Nuevo Proveedor'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                aria-label="Cerrar"
                className="p-1 rounded-md hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Nombre comercial *</label>
                <input
                  type="text"
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="Ej. Distribuidora Cervecería Nacional"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Razón social</label>
                <input
                  type="text"
                  value={supLegalName}
                  onChange={(e) => setSupLegalName(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">RUC / Cédula</label>
                <input
                  type="text"
                  value={supRuc}
                  onChange={(e) => setSupRuc(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Persona de contacto / Vendedor</label>
                <input
                  type="text"
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Teléfono / WhatsApp</label>
                <input
                  type="text"
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Correo</label>
                <input
                  type="email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Días de crédito</label>
                <input
                  type="number"
                  min={0}
                  value={supCreditDays}
                  onChange={(e) => setSupCreditDays(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Productos que provee</label>
                <input
                  type="text"
                  value={supProducts}
                  onChange={(e) => setSupProducts(e.target.value)}
                  placeholder="Ej. Cerveza Pilsener, Club, Corona, Hielo..."
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Dirección / Notas</label>
                <input
                  type="text"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                {editingSup ? 'Guardar Cambios' : 'Guardar Proveedor'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
