import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  MessageSquare,
  Plus,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AppState,
  Customer,
  IdentificationType,
  PaymentMethod,
} from '../types/domain';
import {
  buildWhatsAppReminder,
  formatDateTime,
  formatUSD,
  round2,
} from '../utils/accounting';

interface CustomersViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

export function CustomersView({ state, onUpdateState }: CustomersViewProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'con_deuda' | 'vencidos'>('all');
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    state.customers.find((c) => c.balance > 0)?.id || state.customers[0]?.id || '',
  );

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('efectivo');
  const [payNotes, setPayNotes] = useState('');

  // New Customer modal
  const [custModalOpen, setCustModalOpen] = useState(false);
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

  const handleRegisterPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const amt = Math.min(selectedCustomer.balance, Math.max(0, Number(payAmount) || 0));
    if (amt <= 0) return;

    const now = new Date().toISOString();
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';

    onUpdateState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) =>
        c.id === selectedCustomer.id
          ? { ...c, balance: round2(Math.max(0, c.balance - amt)) }
          : c,
      ),
      customerPayments: [
        {
          id: `cpay_${Date.now()}`,
          customerId: selectedCustomer.id,
          createdAt: now,
          amount: round2(amt),
          method: payMethod,
          notes: payNotes.trim() || 'Abono a cuenta fiada',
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
          refId: selectedCustomer.id,
        },
        ...prev.cashMovements,
      ],
    }));

    setPayModalOpen(false);
    setPayAmount('');
    setPayNotes('');
  };

  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    const newCust: Customer = {
      id: `cust_${Date.now()}`,
      name: cName.trim(),
      idType: cIdType,
      idNumber: cIdNum.trim() || '9999999999999',
      phone: cPhone.trim(),
      email: cEmail.trim(),
      address: cAddress.trim(),
      creditLimit: round2(Math.max(0, Number(cLimit) || 0)),
      balance: 0,
    };
    onUpdateState((prev) => ({
      ...prev,
      customers: [...prev.customers, newCust],
    }));
    setSelectedCustomerId(newCust.id);
    setCustModalOpen(false);
    setCName('');
    setCIdNum('');
    setCPhone('');
    setCEmail('');
    setCAddress('');
    setCLimit('');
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
      setTimeout(() => setCopiedId(''), 2500);
    } catch {
      // ignore clipboard errors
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
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Fiados y Cuentas por Cobrar
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Los abonos ingresan automáticamente a caja o banco en la fecha real del cobro sin duplicar la venta
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCustModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo Cliente</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'con_deuda', label: 'Con Saldo' },
            { id: 'vencidos', label: 'Deudas Vencidas' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id as 'all' | 'con_deuda' | 'vencidos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                filterMode === f.id
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente o cédula/RUC..."
            className="pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Customer Directory */}
        <div className="lg:col-span-5 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
          {filteredCustomers.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <Users className="w-9 h-9 text-stone-300 dark:text-stone-700 mx-auto" />
              <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                {state.customers.length === 0
                  ? 'No hay clientes registrados'
                  : 'Ningún cliente coincide con el filtro'}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {state.customers.length === 0
                  ? 'Registra a tus clientes habituales para llevar su cuenta de fiados, envases y recordatorios por WhatsApp.'
                  : 'Cambia el filtro o limpia el buscador.'}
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
                  className={`w-full text-left p-4 flex items-center justify-between gap-3 transition-colors ${
                    active
                      ? 'bg-amber-50/80 dark:bg-amber-950/30'
                      : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {c.name}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                      {c.idNumber} · {c.phone || 'Sin teléfono'}
                      {isOverdue ? ' · Vencido' : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-sm font-bold font-mono tabular-nums ${
                        c.balance > 0
                          ? isOverdue
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                          : 'text-stone-500'
                      }`}
                    >
                      {formatUSD(c.balance)}
                    </p>
                    {customerPendingContainers(c.id) > 0 && (
                      <p className="text-[11px] text-stone-500 font-mono">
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
        <div className="lg:col-span-7 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-5">
          {selectedCustomer ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-4">
                <div>
                  <h3 className="text-lg font-bold font-display flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                    <span>{selectedCustomer.name}</span>
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {selectedCustomer.idType.toUpperCase()}: {selectedCustomer.idNumber} · Tel:{' '}
                    {selectedCustomer.phone || '—'} · Límite: {formatUSD(selectedCustomer.creditLimit)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-stone-500">Saldo pendiente</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {formatUSD(selectedCustomer.balance)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedCustomer.balance > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayAmount(selectedCustomer.balance.toFixed(2));
                      setPayModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Registrar Abono</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleCopyReminder(selectedCustomer)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  {copiedId === selectedCustomer.id ? (
                    <Check className="w-3.5 h-3.5 text-green-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedId === selectedCustomer.id
                      ? 'Recordatorio copiado'
                      : 'Copiar recordatorio WhatsApp'}
                  </span>
                </button>
              </div>

              {(selectedCustomer.balance > 0 ||
                customerPendingContainers(selectedCustomer.id) > 0) && (
                <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-1">
                  <p className="text-[11px] font-semibold text-stone-600 dark:text-stone-400 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Texto listo para WhatsApp</span>
                  </p>
                  <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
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
                  <h4 className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Consumos Fiados
                  </h4>
                  {customerSales.length === 0 ? (
                    <p className="text-xs text-stone-500">Sin consumos fiados registrados.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {customerSales.map((s) => (
                        <div
                          key={s.id}
                          className="p-2.5 rounded-xl border border-stone-100 dark:border-stone-800 flex justify-between text-xs"
                        >
                          <div>
                            <p className="font-mono font-semibold">{s.invoiceSequential}</p>
                            <p className="text-stone-500">{formatDateTime(s.createdAt)}</p>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                            +{formatUSD(s.fiadoAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Abonos Recibidos
                  </h4>
                  {customerPayments.length === 0 ? (
                    <p className="text-xs text-stone-500">Sin abonos registrados aún.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {customerPayments.map((p) => (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-xl border border-stone-100 dark:border-stone-800 flex justify-between text-xs"
                        >
                          <div>
                            <p className="font-medium capitalize">{p.method}</p>
                            <p className="text-stone-500">{formatDateTime(p.createdAt)}</p>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-green-700 dark:text-green-400">
                            -{formatUSD(p.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-stone-500 py-8 text-center">
              Selecciona o crea un cliente para consultar su estado de cuenta.
            </p>
          )}
        </div>
      </div>

      {/* Payment Modal */}
      {payModalOpen && selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleRegisterPayment}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">
              Registrar Abono · {selectedCustomer.name}
            </h3>
            <p className="text-xs text-stone-500">
              Saldo actual: <strong className="font-mono">{formatUSD(selectedCustomer.balance)}</strong>
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Monto a abonar ($)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={selectedCustomer.balance}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Método de cobro</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              >
                <option value="efectivo">Efectivo (entra a caja hoy)</option>
                <option value="transferencia">Transferencia bancaria</option>
                <option value="tarjeta">Tarjeta</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Nota</label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Ej. Abono transferencia"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-semibold"
              >
                Confirmar Abono
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Customer Modal */}
      {custModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomer}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-3"
          >
            <h3 className="text-lg font-bold font-display">Nuevo Cliente</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Nombre completo / Razón social</label>
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Tipo ID</label>
                <select
                  value={cIdType}
                  onChange={(e) => setCIdType(e.target.value as IdentificationType)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                >
                  <option value="cedula">Cédula</option>
                  <option value="ruc">RUC</option>
                  <option value="pasaporte">Pasaporte</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Número</label>
                <input
                  type="text"
                  required
                  value={cIdNum}
                  onChange={(e) => setCIdNum(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Teléfono / WhatsApp</label>
                <input
                  type="text"
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Límite de crédito ($)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={cLimit}
                  onChange={(e) => setCLimit(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Correo electrónico</label>
              <input
                type="email"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Dirección</label>
              <input
                type="text"
                value={cAddress}
                onChange={(e) => setCAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-semibold"
              >
                Guardar Cliente
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
