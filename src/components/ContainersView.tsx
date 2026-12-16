import React, { useState } from 'react';
import { CheckCircle2, Edit3, Plus, Recycle, RotateCcw } from 'lucide-react';
import type { AppState, ContainerMovement, ContainerType } from '../types/domain';
import { formatDateTime, formatUSD, round2 } from '../utils/accounting';

interface ContainersViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

export function ContainersView({ state, onUpdateState }: ContainersViewProps) {
  const [settleMode, setSettleMode] = useState<'reembolso' | 'cruce'>('reembolso');
  const [supplierReturnId, setSupplierReturnId] = useState('');
  const [supplierReturnQty, setSupplierReturnQty] = useState('12');

  // Create / Edit Container Type modal
  const [containerModalOpen, setContainerModalOpen] = useState(false);
  const [editingContainer, setEditingContainer] = useState<ContainerType | null>(null);
  const [cName, setCName] = useState('');
  const [cDeposit, setCDeposit] = useState('');
  const [cEmptyStock, setCEmptyStock] = useState('');
  const [cOwedSup, setCOwedSup] = useState('');

  // New manual container loan/deposit
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [loanContainerId, setLoanContainerId] = useState(state.containers[0]?.id || '');
  const [loanCustomerId, setLoanCustomerId] = useState(state.customers[0]?.id || 'manual');
  const [loanManualCustomerName, setLoanManualCustomerName] = useState('');
  const [loanKind, setLoanKind] = useState<'deposito' | 'prestamo'>('deposito');
  const [loanQty, setLoanQty] = useState('1');

  const fullUnitsByContainer = (containerId: string): number =>
    state.products
      .filter((p) => p.isReturnable && p.containerTypeId === containerId)
      .reduce((acc, p) => acc + Math.max(0, p.stockUnits), 0);

  const openNewContainerModal = () => {
    setEditingContainer(null);
    setCName('');
    setCDeposit('');
    setCEmptyStock('');
    setCOwedSup('');
    setContainerModalOpen(true);
  };

  const openEditContainerModal = (cont: ContainerType) => {
    setEditingContainer(cont);
    setCName(cont.name);
    setCDeposit(String(cont.depositValue));
    setCEmptyStock(String(cont.emptyInStock));
    setCOwedSup(String(cont.owedToSuppliers));
    setContainerModalOpen(true);
  };

  const handleSaveContainerType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    const payload: ContainerType = {
      id: editingContainer ? editingContainer.id : `cont_${Date.now()}`,
      name: cName.trim(),
      depositValue: round2(Math.max(0, Number(cDeposit) || 0)),
      emptyInStock: Math.max(0, Number(cEmptyStock) || 0),
      loanedToCustomers: editingContainer ? editingContainer.loanedToCustomers : 0,
      owedToSuppliers: Math.max(0, Number(cOwedSup) || 0),
    };

    onUpdateState((prev) => ({
      ...prev,
      containers: editingContainer
        ? prev.containers.map((c) => (c.id === payload.id ? payload : c))
        : [...prev.containers, payload],
    }));
    setContainerModalOpen(false);
  };

  const handleSettleCustomerContainer = (
    mov: ContainerMovement,
    method: 'reembolso' | 'cruce',
  ) => {
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';
    const now = new Date().toISOString();

    onUpdateState((prev) => {
      const nextContainers = prev.containers.map((c) =>
        c.id === mov.containerTypeId
          ? {
              ...c,
              emptyInStock: c.emptyInStock + mov.quantity,
              loanedToCustomers: Math.max(0, c.loanedToCustomers - mov.quantity),
            }
          : c,
      );

      const nextMovements = prev.containerMovements.map((m) =>
        m.id === mov.id
          ? {
              ...m,
              settled: true,
              notes: `${m.notes || ''} · Liquidado (${
                method === 'reembolso' ? 'Reembolso desde caja' : 'Cruzado con compra/saldo'
              })`,
            }
          : m,
      );

      const nextCashMovements = [...prev.cashMovements];
      let nextCustomers = prev.customers;

      if (mov.depositAmount > 0 && method === 'reembolso') {
        nextCashMovements.unshift({
          id: `cm_ret_${Date.now()}`,
          sessionId,
          createdAt: now,
          direction: 'egreso',
          origin: 'devolucion_envase',
          method: 'efectivo',
          amount: round2(mov.depositAmount),
          description: `Devolución garantía ${mov.quantity} envases · ${mov.customerName}`,
          isCustodyDeposit: true,
          refId: mov.id,
        });
      } else if (mov.depositAmount > 0 && method === 'cruce') {
        nextCustomers = prev.customers.map((c) =>
          c.id === mov.customerId
            ? { ...c, balance: round2(Math.max(0, c.balance - mov.depositAmount)) }
            : c,
        );
        nextCashMovements.unshift({
          id: `cm_cruce_${Date.now()}`,
          sessionId,
          createdAt: now,
          direction: 'egreso',
          origin: 'devolucion_envase',
          method: 'efectivo',
          amount: round2(mov.depositAmount),
          description: `Cruce garantía envases con compra/saldo · ${mov.customerName}`,
          isCustodyDeposit: true,
          refId: mov.id,
        });
      }

      return {
        ...prev,
        containers: nextContainers,
        containerMovements: nextMovements,
        cashMovements: nextCashMovements,
        customers: nextCustomers,
      };
    });
  };

  const handleReturnToSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Number(supplierReturnQty) || 0);
    if (!supplierReturnId) return;
    onUpdateState((prev) => ({
      ...prev,
      containers: prev.containers.map((c) =>
        c.id === supplierReturnId
          ? {
              ...c,
              emptyInStock: Math.max(0, c.emptyInStock - qty),
              owedToSuppliers: Math.max(0, c.owedToSuppliers - qty),
            }
          : c,
      ),
      containerMovements: [
        {
          id: `cm_sup_${Date.now()}`,
          containerTypeId: supplierReturnId,
          customerId: '',
          customerName: 'Proveedor',
          createdAt: new Date().toISOString(),
          kind: 'devolucion_proveedor',
          quantity: qty,
          depositAmount: 0,
          settled: true,
          notes: `Entrega de ${qty} envases vacíos al proveedor`,
        },
        ...prev.containerMovements,
      ],
    }));
    setSupplierReturnId('');
  };

  const handleAddLoan = (e: React.FormEvent) => {
    e.preventDefault();
    const cont =
      state.containers.find((c) => c.id === loanContainerId) || state.containers[0];
    if (!cont) return;

    const cust =
      loanCustomerId !== 'manual'
        ? state.customers.find((c) => c.id === loanCustomerId)
        : null;
    const customerName = cust?.name || loanManualCustomerName.trim() || 'Cliente ocasional';
    const customerId = cust?.id || 'cust_final';

    const qty = Math.max(1, Number(loanQty) || 1);
    const depositAmount = loanKind === 'deposito' ? round2(qty * cont.depositValue) : 0;
    const now = new Date().toISOString();
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';

    onUpdateState((prev) => ({
      ...prev,
      containers: prev.containers.map((c) =>
        c.id === cont.id ? { ...c, loanedToCustomers: c.loanedToCustomers + qty } : c,
      ),
      containerMovements: [
        {
          id: `cm_man_${Date.now()}`,
          containerTypeId: cont.id,
          customerId,
          customerName,
          createdAt: now,
          kind: loanKind,
          quantity: qty,
          depositAmount,
          settled: false,
          notes: loanKind === 'deposito' ? 'Depósito en custodia' : 'Préstamo directo de casco/jaba',
        },
        ...prev.containerMovements,
      ],
      cashMovements:
        depositAmount > 0
          ? [
              {
                id: `cm_dep_${Date.now()}`,
                sessionId,
                createdAt: now,
                direction: 'ingreso',
                origin: 'deposito_envase',
                method: 'efectivo',
                amount: depositAmount,
                description: `Garantía ${qty}x ${cont.name} · ${customerName}`,
                isCustodyDeposit: true,
              },
              ...prev.cashMovements,
            ]
          : prev.cashMovements,
    }));
    setLoanManualCustomerName('');
    setLoanModalOpen(false);
  };

  const pendingCustomerMovements = state.containerMovements.filter(
    (m) => !m.settled && (m.kind === 'deposito' || m.kind === 'prestamo'),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Envases Retornables (Cascos y Jabas)
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Las garantías recibidas y devueltas se registran en custodia sin distorsionar tus ventas ni ganancias reales
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewContainerModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Tipo de Envase</span>
          </button>
          <button
            type="button"
            disabled={state.containers.length === 0}
            onClick={() => {
              setLoanContainerId(state.containers[0]?.id || '');
              setLoanCustomerId(state.customers[0]?.id || 'manual');
              setLoanManualCustomerName('');
              setLoanQty('1');
              setLoanModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-40 text-white text-sm font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar Préstamo / Garantía</span>
          </button>
        </div>
      </div>

      {/* Independent Container Inventory Cards */}
      {state.containers.length === 0 ? (
        <div className="bg-white dark:bg-[#1C1917] border border-dashed border-stone-300 dark:border-stone-700 rounded-2xl p-10 text-center space-y-3">
          <Recycle className="w-10 h-10 text-stone-300 dark:text-stone-700 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
              Aún no has creado tipos de envases retornables
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Crea tus propios tipos de envases (ej. Botella 600ml, Botella 1L, Jaba 12) con el valor de garantía que manejas.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewContainerModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Crear primer tipo de envase</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {state.containers.map((cont) => {
            const fullCount = fullUnitsByContainer(cont.id);
            return (
              <div
                key={cont.id}
                className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold font-display flex items-center gap-2">
                      <Recycle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                      <span>{cont.name}</span>
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400 font-mono">
                      Garantía estándar: {formatUSD(cont.depositValue)} / u.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditContainerModal(cont)}
                    aria-label={`Editar ${cont.name}`}
                    className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                    <p className="text-stone-500">Llenos (en stock)</p>
                    <p className="text-lg font-bold font-mono tabular-nums">{fullCount}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                    <p className="text-stone-500">Vacíos en bodega</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-green-700 dark:text-green-400">
                      {cont.emptyInStock}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                    <p className="text-stone-500">Prestados clientes</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {cont.loanedToCustomers}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
                    <p className="text-stone-500">Por devolver proveedor</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
                      {cont.owedToSuppliers}
                    </p>
                  </div>
                </div>

                {cont.owedToSuppliers > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSupplierReturnId(cont.id);
                      setSupplierReturnQty(String(Math.min(cont.emptyInStock || 12, cont.owedToSuppliers)));
                    }}
                    className="w-full py-2 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Devolver vacíos al proveedor</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pending Customer Loans & Custody Deposits */}
      <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold font-display">
            Envases Prestados y Garantías por Liquidar ({pendingCustomerMovements.length})
          </h3>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-stone-500">Al devolver:</span>
            <select
              value={settleMode}
              onChange={(e) => setSettleMode(e.target.value as 'reembolso' | 'cruce')}
              aria-label="Modo de liquidación de garantía"
              className="px-2.5 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900"
            >
              <option value="reembolso">Reembolsar garantía desde caja</option>
              <option value="cruce">Cruzar con compra / saldo fiado</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 border-b border-stone-200 dark:border-stone-800">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Fecha</th>
                <th className="text-left px-4 py-3 font-medium">Cliente</th>
                <th className="text-left px-4 py-3 font-medium">Tipo de envase</th>
                <th className="text-right px-4 py-3 font-medium">Cantidad</th>
                <th className="text-right px-4 py-3 font-medium">Garantía en custodia</th>
                <th className="text-right px-4 py-3 font-medium">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
              {pendingCustomerMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-stone-500">
                    No hay envases prestados ni garantías pendientes de devolución.
                  </td>
                </tr>
              ) : (
                pendingCustomerMovements.map((mov) => {
                  const cont = state.containers.find((c) => c.id === mov.containerTypeId);
                  return (
                    <tr key={mov.id}>
                      <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                        {formatDateTime(mov.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-semibold">{mov.customerName}</td>
                      <td className="px-4 py-3">
                        {cont?.name || mov.containerTypeId} ·{' '}
                        <span className="text-stone-500">
                          {mov.kind === 'deposito' ? 'Con garantía' : 'Préstamo sin garantía'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                        {mov.quantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatUSD(mov.depositAmount)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSettleCustomerContainer(mov, settleMode)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Registrar devolución</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Container Type Modal */}
      {containerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveContainerType}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">
              {editingContainer ? 'Editar Tipo de Envase' : 'Nuevo Tipo de Envase Retornable'}
            </h3>
            <div>
              <label className="block text-xs font-medium mb-1">Nombre del envase / jaba</label>
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="Ej. Botella Retornable 600ml o Jaba 12"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Garantía ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={cDeposit}
                  onChange={(e) => setCDeposit(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Vacíos hoy</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={cEmptyStock}
                  onChange={(e) => setCEmptyStock(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Debo prov.</label>
                <input
                  type="number"
                  min={0}
                  value={cOwedSup}
                  onChange={(e) => setCOwedSup(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setContainerModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-semibold"
              >
                Guardar Envase
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supplier Return Modal */}
      {supplierReturnId && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleReturnToSupplier}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-sm w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">Devolver Vacíos a Proveedor</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Cantidad entregada</label>
              <input
                type="number"
                min={1}
                required
                value={supplierReturnQty}
                onChange={(e) => setSupplierReturnQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSupplierReturnId('')}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-semibold"
              >
                Confirmar entrega
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Loan/Deposit Modal */}
      {loanModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddLoan}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">Registrar Préstamo o Garantía</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Cliente</label>
              <select
                value={loanCustomerId}
                onChange={(e) => setLoanCustomerId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              >
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value="manual">Cliente ocasional / Ingresar nombre</option>
              </select>
            </div>
            {loanCustomerId === 'manual' && (
              <div>
                <label className="block text-xs font-medium mb-1">Nombre del cliente</label>
                <input
                  type="text"
                  required
                  value={loanManualCustomerName}
                  onChange={(e) => setLoanManualCustomerName(e.target.value)}
                  placeholder="Ej. Luis Pérez"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">Tipo de envase</label>
              <select
                value={loanContainerId}
                onChange={(e) => setLoanContainerId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              >
                {state.containers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({formatUSD(c.depositValue)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Modalidad</label>
                <select
                  value={loanKind}
                  onChange={(e) => setLoanKind(e.target.value as 'deposito' | 'prestamo')}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                >
                  <option value="deposito">Deja depósito en garantía</option>
                  <option value="prestamo">Préstamo (fiado casco)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Cantidad</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={loanQty}
                  onChange={(e) => setLoanQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLoanModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-semibold"
              >
                Registrar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
