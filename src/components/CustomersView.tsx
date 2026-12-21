import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Edit3,
  Eye,
  MessageSquare,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AppState,
  Customer,
  CustomerPayment,
  IdentificationType,
  PaymentMethod,
} from '../types/domain';
import {
  appendAuditLog,
  buildWhatsAppReminder,
  deleteCustomerPaymentFromState,
  formatDateTime,
  formatUSD,
  resolveBusinessBankNames,
  round2,
  updateCustomerPaymentInState,
} from '../utils/accounting';
import { ImagePickerField } from './ImagePickerField';
import type { LightboxPayload } from './MediaLightboxModal';
import { useUiFeedback } from './ToastContext';

interface CustomersViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
}

export function CustomersView({
  state,
  onUpdateState,
  onOpenLightbox,
}: CustomersViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const [filterMode, setFilterMode] = useState<'all' | 'con_deuda' | 'vencidos'>('all');
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    state.customers.find((c) => c.balance > 0)?.id || state.customers[0]?.id || '',
  );

  const businessBanks = useMemo(() => resolveBusinessBankNames(state), [state]);
  const defaultBank = businessBanks[0] || 'Banco Pichincha';

  // Payment create / edit modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<CustomerPayment | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('efectivo');
  const [payBank, setPayBank] = useState(defaultBank);
  const [payRef, setPayRef] = useState('');
  const [payMediaId, setPayMediaId] = useState<string | undefined>(undefined);
  const [payNotes, setPayNotes] = useState('');

  // Customer create / edit modal
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [editingCust, setEditingCust] = useState<Customer | null>(null);
  const [cName, setCName] = useState('');
  const [cIdType, setCIdType] = useState<IdentificationType>('cedula');
  const [cIdNum, setCIdNum] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cLimit, setCLimit] = useState('');

  const [copiedId, setCopiedId] = useState('');
  const todayDate = new Date().toISOString().slice(0, 10);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.customers.filter((c) => {
      if (filterMode === 'con_deuda' && c.balance <= 0) return false;
      if (
        filterMode === 'vencidos' &&
        !(c.balance > 0 && c.lastDueDate && c.lastDueDate < todayDate)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.idNumber.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [state.customers, filterMode, search, todayDate]);

  const selectedCustomer = state.customers.find((c) => c.id === selectedCustomerId);

  const customerPendingContainers = (custId: string): number =>
    state.containerMovements
      .filter((m) => !m.settled && m.customerId === custId)
      .reduce((acc, m) => acc + m.quantity, 0);

  const openNewCustomer = () => {
    setEditingCust(null);
    setCName('');
    setCIdType('cedula');
    setCIdNum('');
    setCPhone('');
    setCEmail('');
    setCAddress('');
    setCLimit('');
    setCustModalOpen(true);
  };

  const openEditCustomer = (cust: Customer) => {
    setEditingCust(cust);
    setCName(cust.name);
    setCIdType(cust.idType);
    setCIdNum(cust.idNumber);
    setCPhone(cust.phone);
    setCEmail(cust.email);
    setCAddress(cust.address);
    setCLimit(String(cust.creditLimit));
    setCustModalOpen(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    const payload: Customer = {
      id: editingCust ? editingCust.id : `cust_${Date.now()}`,
      name: cName.trim(),
      idType: cIdType,
      idNumber: cIdNum.trim() || '9999999999999',
      phone: cPhone.trim(),
      email: cEmail.trim(),
      address: cAddress.trim(),
      creditLimit: round2(Math.max(0, Number(cLimit) || 0)),
      balance: editingCust ? editingCust.balance : 0,
      lastDueDate: editingCust?.lastDueDate,
    };

    onUpdateState((prev) => {
      const exists = prev.customers.some((c) => c.id === payload.id);
      return appendAuditLog(
        {
          ...prev,
          customers: exists
            ? prev.customers.map((c) => (c.id === payload.id ? payload : c))
            : [...prev.customers, payload],
        },
        {
          action: exists ? 'editar' : 'crear',
          entity: 'Cliente',
          detail: `${exists ? 'Actualizado' : 'Creado'} cliente "${payload.name}"`,
        },
      );
    });
    setSelectedCustomerId(payload.id);
    showToast(editingCust ? 'Cliente actualizado' : 'Cliente registrado', 'success');
    setCustModalOpen(false);
  };

  const handleDeleteCustomer = async (cust: Customer) => {
    const ok = await confirm({
      title: `Eliminar cliente "${cust.name}"`,
      message:
        cust.balance > 0
          ? `Este cliente tiene un saldo fiado pendiente de ${formatUSD(cust.balance)}. Si lo eliminas se perderá el seguimiento directo de su deuda.`
          : 'Se eliminará este cliente del directorio (las ventas históricas conservan su nombre).',
      confirmLabel: 'Eliminar cliente',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          customers: prev.customers.filter((c) => c.id !== cust.id),
        },
        {
          action: 'eliminar',
          entity: 'Cliente',
          detail: `Eliminado cliente "${cust.name}"`,
        },
      ),
    );
    setSelectedCustomerId('');
    showToast(`Cliente "${cust.name}" eliminado`, 'info');
  };

  const openNewPayment = (cust: Customer) => {
    setEditingPayment(null);
    setPayAmount(cust.balance.toFixed(2));
    setPayMethod('efectivo');
    setPayBank(defaultBank);
    setPayRef('');
    setPayMediaId(undefined);
    setPayNotes('');
    setPayModalOpen(true);
  };

  const openEditPayment = (payment: CustomerPayment) => {
    setEditingPayment(payment);
    setPayAmount(payment.amount.toFixed(2));
    setPayMethod(payment.method);
    setPayBank(payment.bankName || defaultBank);
    setPayRef(payment.transferRef || '');
    setPayMediaId(payment.transferMediaId);
    setPayNotes(payment.notes);
    setPayModalOpen(true);
  };

  const handleSavePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;

    if (editingPayment) {
      const amt = round2(Math.max(0.01, Number(payAmount) || 0));
      const updated: CustomerPayment = {
        ...editingPayment,
        amount: amt,
        method: payMethod,
        notes: payNotes.trim() || 'Abono a cuenta fiada',
        ...(payMethod === 'transferencia'
          ? {
              bankName: payBank,
              transferRef: payRef.trim(),
              transferMediaId: payMediaId,
              transferStatus: editingPayment.transferStatus || 'verificado',
            }
          : {
              bankName: undefined,
              transferRef: undefined,
              transferMediaId: undefined,
              transferStatus: undefined,
            }),
      };
      onUpdateState((prev) => updateCustomerPaymentInState(prev, editingPayment.id, updated));
      showToast('Abono actualizado y saldo recalculado', 'success');
      setPayModalOpen(false);
      return;
    }

    const amt = Math.min(selectedCustomer.balance, Math.max(0, Number(payAmount) || 0));
    if (amt <= 0) return;

    const now = new Date().toISOString();
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';
    const cpayId = `cpay_${Date.now()}`;

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === selectedCustomer.id
              ? { ...c, balance: round2(Math.max(0, c.balance - amt)) }
              : c,
          ),
          customerPayments: [
            {
              id: cpayId,
              customerId: selectedCustomer.id,
              createdAt: now,
              amount: round2(amt),
              method: payMethod,
              notes: payNotes.trim() || 'Abono a cuenta fiada',
              ...(payMethod === 'transferencia'
                ? {
                    bankName: payBank,
                    transferRef: payRef.trim(),
                    transferMediaId: payMediaId,
                    transferStatus: 'verificado' as const,
                  }
                : {}),
            },
            ...prev.customerPayments,
          ],
          cashMovements: [
            {
              id: `cm_ab_${Date.now()}`,
              sessionId,
              createdAt: now,
              direction: 'ingreso',
              origin: 'abono_fiado',
              method: payMethod,
              amount: round2(amt),
              description: `Abono fiado · ${selectedCustomer.name}`,
              isCustodyDeposit: false,
              refId: cpayId,
              ...(payMethod === 'transferencia'
                ? {
                    bankName: payBank,
                    transferRef: payRef.trim(),
                    transferMediaId: payMediaId,
                    transferStatus: 'verificado' as const,
                  }
                : {}),
            },
            ...prev.cashMovements,
          ],
        },
        {
          action: 'cobrar',
          entity: 'Abono Fiado',
          detail: `${selectedCustomer.name} abonó ${formatUSD(amt)} (${payMethod})`,
        },
      ),
    );

    showToast(`Abono de ${formatUSD(amt)} registrado`, 'success');
    setPayModalOpen(false);
    setPayAmount('');
    setPayNotes('');
    setPayRef('');
    setPayMediaId(undefined);
  };

  const handleDeletePayment = async (payment: CustomerPayment) => {
    const ok = await confirm({
      title: `Anular abono de ${formatUSD(payment.amount)}`,
      message:
        'Se devolverá este monto al saldo pendiente del cliente y se eliminará el ingreso de caja/banco.',
      confirmLabel: 'Sí, anular abono',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => deleteCustomerPaymentFromState(prev, payment.id));
    showToast('Abono anulado y saldo restaurado', 'info');
  };

  const handleCopyReminder = async (cust: Customer) => {
    const text = buildWhatsAppReminder(
      cust,
      customerPendingContainers(cust.id),
      state.config.businessName,
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(cust.id);
      showToast('Recordatorio copiado al portapapeles', 'success');
      setTimeout(() => setCopiedId(''), 2500);
    } catch {
      // ignore
    }
  };

  const customerSales = selectedCustomer
    ? state.sales.filter(
        (s) => s.customerId === selectedCustomer.id && s.status === 'completada' && s.fiadoAmount > 0,
      )
    : [];
  const customerPayments = selectedCustomer
    ? state.customerPayments.filter((p) => p.customerId === selectedCustomer.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display tracking-tight text-[#18181B] dark:text-[#FAFAFA]">
            Fiados y Cuentas por Cobrar
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Edita o elimina clientes, registra abonos en efectivo/transferencia con captura y envía recordatorios
          </p>
        </div>
        <button
          type="button"
          onClick={openNewCustomer}
          className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nuevo Cliente</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'con_deuda', label: 'Con Saldo' },
            { id: 'vencidos', label: 'Deudas Vencidas' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id as 'all' | 'con_deuda' | 'vencidos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                filterMode === f.id
                  ? 'bg-[#9A3412] text-white'
                  : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente o cédula/RUC..."
            className="pl-8 pr-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs focus:outline-none focus:border-[#9A3412]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Customer Directory */}
        <div className="lg:col-span-5 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg divide-y divide-[#E7E5E4] dark:divide-[#27272A] overflow-hidden">
          {filteredCustomers.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Users className="w-8 h-8 text-[#71717A] mx-auto" />
              <p className="text-sm font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                {state.customers.length === 0
                  ? 'No hay clientes registrados'
                  : 'Ningún cliente coincide con el filtro'}
              </p>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Registra a tus clientes habituales para llevar su cuenta de fiados, envases y recordatorios por WhatsApp.
              </p>
            </div>
          ) : (
            filteredCustomers.map((c) => {
              const isOverdue = Boolean(c.balance > 0 && c.lastDueDate && c.lastDueDate < todayDate);
              const active = c.id === selectedCustomerId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCustomerId(c.id)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                    active
                      ? 'bg-[#9A3412]/[0.06] dark:bg-[#9A3412]/15'
                      : 'hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]/60'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#18181B] dark:text-[#FAFAFA] truncate">
                      {c.name}
                    </p>
                    <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate">
                      {c.idNumber} · {c.phone || 'Sin teléfono'}
                      {isOverdue ? ' · Vencido' : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-xs font-bold font-mono tabular-nums ${
                        c.balance > 0
                          ? isOverdue
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-[#9A3412] dark:text-[#D97706]'
                          : 'text-[#71717A]'
                      }`}
                    >
                      {formatUSD(c.balance)}
                    </p>
                    {customerPendingContainers(c.id) > 0 && (
                      <p className="text-[11px] text-[#71717A] font-mono tabular-nums">
                        {customerPendingContainers(c.id)} envases
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Account Statement */}
        <div className="lg:col-span-7 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-5">
          {selectedCustomer ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E5E4] dark:border-[#27272A] pb-4">
                <div>
                  <h3 className="text-base font-semibold font-display flex items-center gap-2 text-[#18181B] dark:text-[#FAFAFA]">
                    <UserCheck className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
                    <span>{selectedCustomer.name}</span>
                  </h3>
                  <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
                    {selectedCustomer.idType.toUpperCase()}: {selectedCustomer.idNumber} · Tel:{' '}
                    {selectedCustomer.phone || '—'} · Límite:{' '}
                    <span className="font-mono tabular-nums">
                      {formatUSD(selectedCustomer.creditLimit)}
                    </span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Saldo pendiente</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-[#9A3412] dark:text-[#D97706]">
                    {formatUSD(selectedCustomer.balance)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedCustomer.balance > 0 && (
                  <button
                    type="button"
                    onClick={() => openNewPayment(selectedCustomer)}
                    className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Registrar Abono / Pagar Todo</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openEditCustomer(selectedCustomer)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar Cliente</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteCustomer(selectedCustomer)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyReminder(selectedCustomer)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                >
                  {copiedId === selectedCustomer.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedId === selectedCustomer.id ? 'Recordatorio copiado' : 'Copiar WhatsApp'}
                  </span>
                </button>
              </div>

              {(selectedCustomer.balance > 0 ||
                customerPendingContainers(selectedCustomer.id) > 0) && (
                <div className="p-3.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-1">
                  <p className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA] flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Texto listo para WhatsApp</span>
                  </p>
                  <p className="text-xs text-[#18181B] dark:text-[#FAFAFA] leading-relaxed">
                    {buildWhatsAppReminder(
                      selectedCustomer,
                      customerPendingContainers(selectedCustomer.id),
                      state.config.businessName,
                    )}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                    Consumos Fiados
                  </h4>
                  {customerSales.length === 0 ? (
                    <p className="text-xs text-[#71717A]">Sin consumos fiados registrados.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {customerSales.map((s) => (
                        <div
                          key={s.id}
                          className="p-2.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] flex justify-between text-xs"
                        >
                          <div>
                            <p className="font-mono font-semibold">{s.invoiceSequential}</p>
                            <p className="text-[11px] text-[#71717A]">
                              {formatDateTime(s.createdAt)}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-[#9A3412] dark:text-[#D97706]">
                            +{formatUSD(s.fiadoAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                    Abonos Recibidos
                  </h4>
                  {customerPayments.length === 0 ? (
                    <p className="text-xs text-[#71717A]">Sin abonos registrados aún.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {customerPayments.map((p) => (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium capitalize">
                              {p.method}
                              {p.bankName ? ` · ${p.bankName}` : ''}
                            </p>
                            <p className="text-[11px] text-[#71717A] truncate">
                              {formatDateTime(p.createdAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              -{formatUSD(p.amount)}
                            </span>
                            {p.transferMediaId && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenLightbox({
                                    title: `Abono · ${selectedCustomer.name}`,
                                    subtitle: `${p.bankName || 'Transferencia'} · ${formatUSD(p.amount)}`,
                                    mediaId: p.transferMediaId,
                                  })
                                }
                                aria-label="Ver captura abono"
                                className="p-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]"
                              >
                                <Eye className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditPayment(p)}
                              aria-label="Editar abono"
                              className="p-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(p)}
                              aria-label="Anular abono"
                              className="p-1 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-[#71717A] py-8 text-center">
              Selecciona o crea un cliente para consultar su estado de cuenta.
            </p>
          )}
        </div>
      </div>

      {/* Payment Create / Edit Modal */}
      {payModalOpen && selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePayment}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-2.5">
              <h3 className="text-base font-semibold font-display">
                {editingPayment ? 'Editar Abono' : 'Registrar Abono'} · {selectedCustomer.name}
              </h3>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md text-[#71717A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#71717A]">
              Saldo actual:{' '}
              <strong className="font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
                {formatUSD(selectedCustomer.balance)}
              </strong>
            </p>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                  Monto a abonar ($)
                </label>
                {!editingPayment && (
                  <button
                    type="button"
                    onClick={() => setPayAmount(selectedCustomer.balance.toFixed(2))}
                    className="text-[11px] font-semibold text-[#9A6B12] dark:text-[#F5D77F] hover:underline"
                  >
                    Pagar Todo ({formatUSD(selectedCustomer.balance)})
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={editingPayment ? undefined : selectedCustomer.balance}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-[#FAFAFA] dark:bg-[#0A0A0C] font-mono tabular-nums text-xs focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Método de cobro
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              >
                <option value="efectivo">Efectivo (entra a caja hoy)</option>
                <option value="transferencia">Transferencia bancaria</option>
                <option value="tarjeta">Tarjeta</option>
              </select>
            </div>
            {payMethod === 'transferencia' && (
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={payBank}
                    onChange={(e) => setPayBank(e.target.value)}
                    aria-label="Banco de transferencia"
                    className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs"
                  >
                    {businessBanks.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                    {payBank && !businessBanks.includes(payBank) && (
                      <option value={payBank}>{payBank}</option>
                    )}
                  </select>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="N° Comprobante"
                    className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs"
                  />
                </div>
                <ImagePickerField
                  label="Captura transferencia"
                  kind="transfer"
                  mediaId={payMediaId}
                  onChange={(next) => setPayMediaId(next.mediaId)}
                  compact
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Nota
              </label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Ej. Abono transferencia"
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                {editingPayment ? 'Guardar Cambios' : 'Confirmar Abono'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Create / Edit Modal */}
      {custModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCustomer}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-2.5">
              <h3 className="text-base font-semibold font-display">
                {editingCust ? `Editar · ${editingCust.name}` : 'Nuevo Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md text-[#71717A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Nombre completo / Razón social *
              </label>
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Tipo ID
                </label>
                <select
                  value={cIdType}
                  onChange={(e) => setCIdType(e.target.value as IdentificationType)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                >
                  <option value="cedula">Cédula</option>
                  <option value="ruc">RUC</option>
                  <option value="pasaporte">Pasaporte</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Número
                </label>
                <input
                  type="text"
                  required
                  value={cIdNum}
                  onChange={(e) => setCIdNum(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Teléfono / WhatsApp
                </label>
                <input
                  type="text"
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Límite de crédito ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={cLimit}
                  onChange={(e) => setCLimit(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Correo electrónico
              </label>
              <input
                type="email"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Dirección
              </label>
              <input
                type="text"
                value={cAddress}
                onChange={(e) => setCAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                {editingCust ? 'Guardar Cambios' : 'Guardar Cliente'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
