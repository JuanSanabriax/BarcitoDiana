import React, { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, Plus, Recycle, RotateCcw, Trash2 } from 'lucide-react';
import type { AppState, ContainerMovement, ContainerType } from '../types/domain';
import { appendAuditLog, formatDateTime, formatUSD, round2 } from '../utils/accounting';
import { DataTableShell, type TableColumn } from './DataTableShell';
import { useUiFeedback } from './ToastContext';

interface ContainersViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

export function ContainersView({ state, onUpdateState }: ContainersViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const [settleMode, setSettleMode] = useState<'reembolso' | 'cruce'>('reembolso');
  const [supplierReturnId, setSupplierReturnId] = useState('');
  const [supplierReturnQty, setSupplierReturnQty] = useState('12');
  const [loanSearch, setLoanSearch] = useState('');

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

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          containers: editingContainer
            ? prev.containers.map((c) => (c.id === payload.id ? payload : c))
            : [...prev.containers, payload],
        },
        {
          action: editingContainer ? 'editar' : 'crear',
          entity: 'Tipo de Envase',
          detail: `${payload.name} · Garantía ${formatUSD(payload.depositValue)}`,
        },
      ),
    );
    showToast(editingContainer ? 'Envase actualizado' : 'Tipo de envase creado');
    setContainerModalOpen(false);
  };

  const handleDeleteContainerType = async (cont: ContainerType) => {
    const linkedProducts = state.products.filter(
      (p) => p.isReturnable && p.containerTypeId === cont.id,
    );
    const ok = await confirm({
      title: 'Eliminar tipo de envase',
      message:
        linkedProducts.length > 0
          ? `"${cont.name}" está vinculado a ${linkedProducts.length} producto(s). Si lo eliminas, esos productos quedarán como no retornables.`
          : `¿Eliminar el tipo de envase "${cont.name}"?`,
      confirmLabel: 'Eliminar envase',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          containers: prev.containers.filter((c) => c.id !== cont.id),
          products: prev.products.map((p) =>
            p.containerTypeId === cont.id
              ? { ...p, isReturnable: false, containerTypeId: '' }
              : p,
          ),
        },
        {
          action: 'eliminar',
          entity: 'Tipo de Envase',
          detail: cont.name,
        },
      ),
    );
    showToast(`Envase "${cont.name}" eliminado`, 'warning');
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
    showToast('Devolución de envase registrada');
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

  const pendingCustomerMovements = useMemo(() => {
    const q = loanSearch.trim().toLowerCase();
    return state.containerMovements.filter((m) => {
      if (m.settled || (m.kind !== 'deposito' && m.kind !== 'prestamo')) return false;
      if (!q) return true;
      return m.customerName.toLowerCase().includes(q) || m.containerTypeId.toLowerCase().includes(q);
    });
  }, [state.containerMovements, loanSearch]);

  const loanColumns: TableColumn<ContainerMovement>[] = [
    {
      key: 'fecha',
      header: 'Fecha',
      sortValue: (m) => m.createdAt,
      render: (m) => (
        <span className="text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums whitespace-nowrap">
          {formatDateTime(m.createdAt)}
        </span>
      ),
    },
    {
      key: 'cliente',
      header: 'Cliente',
      sortValue: (m) => m.customerName,
      render: (m) => <span className="font-semibold">{m.customerName}</span>,
    },
    {
      key: 'tipo',
      header: 'Tipo de envase',
      render: (m) => {
        const cont = state.containers.find((c) => c.id === m.containerTypeId);
        return (
          <span>
            {cont?.name || m.containerTypeId} ·{' '}
            <span className="text-[#71717A]">
              {m.kind === 'deposito' ? 'Con garantía' : 'Préstamo sin garantía'}
            </span>
          </span>
        );
      },
    },
    {
      key: 'cantidad',
      header: 'Cantidad',
      align: 'right',
      sortValue: (m) => m.quantity,
      render: (m) => <span className="font-mono tabular-nums font-bold">{m.quantity}</span>,
    },
    {
      key: 'garantia',
      header: 'Garantía en custodia',
      align: 'right',
      sortValue: (m) => m.depositAmount,
      render: (m) => <span className="font-mono tabular-nums">{formatUSD(m.depositAmount)}</span>,
    },
    {
      key: 'accion',
      header: 'Acción',
      align: 'right',
      render: (m) => (
        <button
          type="button"
          onClick={() => handleSettleCustomerContainer(m, settleMode)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium whitespace-nowrap"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Registrar devolución</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display tracking-tight text-[#18181B] dark:text-[#FAFAFA]">
            Envases Retornables (Cascos y Jabas)
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Las garantías recibidas y devueltas se registran en custodia sin distorsionar tus ventas ni ganancias reales
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewContainerModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-40 text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar Préstamo / Garantía</span>
          </button>
        </div>
      </div>

      {/* Independent Container Inventory Cards */}
      {state.containers.length === 0 ? (
        <div className="bg-white dark:bg-[#141416] border border-dashed border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-10 text-center space-y-3">
          <Recycle className="w-9 h-9 text-[#71717A] mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#18181B] dark:text-[#FAFAFA]">
              Aún no has creado tipos de envases retornables
            </p>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Crea tus propios tipos de envases (ej. Botella 600ml, Botella 1L, Jaba 12) con el valor de garantía que manejas.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewContainerModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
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
                className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold font-display flex items-center gap-2 text-[#18181B] dark:text-[#FAFAFA]">
                      <Recycle className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
                      <span>{cont.name}</span>
                    </h3>
                    <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums mt-0.5">
                      Garantía estándar: {formatUSD(cont.depositValue)} / u.
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditContainerModal(cont)}
                      aria-label={`Editar ${cont.name}`}
                      className="p-1.5 rounded-md text-[#71717A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteContainerType(cont)}
                      aria-label={`Eliminar ${cont.name}`}
                      className="p-1.5 rounded-md text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <div className="p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                    <p className="text-[11px] text-[#71717A]">Llenos (en stock)</p>
                    <p className="text-base font-bold font-mono tabular-nums mt-0.5">{fullCount}</p>
                  </div>
                  <div className="p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                    <p className="text-[11px] text-[#71717A]">Vacíos en bodega</p>
                    <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {cont.emptyInStock}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                    <p className="text-[11px] text-[#71717A]">Prestados clientes</p>
                    <p className="text-base font-bold font-mono tabular-nums text-[#9A3412] dark:text-[#D97706] mt-0.5">
                      {cont.loanedToCustomers}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                    <p className="text-[11px] text-[#71717A]">Por devolver prov.</p>
                    <p className="text-base font-bold font-mono tabular-nums text-red-700 dark:text-red-400 mt-0.5">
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
                    className="w-full py-2 px-3 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] flex items-center justify-center gap-1.5"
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
      <DataTableShell
        rows={pendingCustomerMovements}
        columns={loanColumns}
        rowKey={(m) => m.id}
        searchQuery={loanSearch}
        onSearchChange={setLoanSearch}
        searchPlaceholder="Buscar cliente con envases prestados..."
        toolbarRight={
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#71717A]">Al devolver:</span>
            <select
              value={settleMode}
              onChange={(e) => setSettleMode(e.target.value as 'reembolso' | 'cruce')}
              aria-label="Modo de liquidación de garantía"
              className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
            >
              <option value="reembolso">Reembolsar garantía desde caja</option>
              <option value="cruce">Cruzar con compra / saldo fiado</option>
            </select>
          </div>
        }
        emptyTitle="No hay envases prestados ni garantías pendientes"
        emptyDescription="Los préstamos de envases y depósitos recibidos desde el POS aparecen aquí para su liquidación."
      />

      {/* Create / Edit Container Type Modal */}
      {containerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveContainerType}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-base font-semibold font-display">
              {editingContainer ? 'Editar Tipo de Envase' : 'Nuevo Tipo de Envase Retornable'}
            </h3>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Nombre del envase / jaba
              </label>
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="Ej. Botella Retornable 600ml o Jaba 12"
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Garantía ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={cDeposit}
                  onChange={(e) => setCDeposit(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Vacíos hoy
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={cEmptyStock}
                  onChange={(e) => setCEmptyStock(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Debo prov.
                </label>
                <input
                  type="number"
                  min={0}
                  value={cOwedSup}
                  onChange={(e) => setCOwedSup(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setContainerModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                Guardar Envase
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supplier Return Modal */}
      {supplierReturnId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleReturnToSupplier}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-sm w-full p-5 space-y-4"
          >
            <h3 className="text-base font-semibold font-display">Devolver Vacíos a Proveedor</h3>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Cantidad entregada
              </label>
              <input
                type="number"
                min={1}
                required
                value={supplierReturnQty}
                onChange={(e) => setSupplierReturnQty(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSupplierReturnId('')}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                Confirmar entrega
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Loan/Deposit Modal */}
      {loanModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddLoan}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-base font-semibold font-display">Registrar Préstamo o Garantía</h3>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Cliente
              </label>
              <select
                value={loanCustomerId}
                onChange={(e) => setLoanCustomerId(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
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
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Nombre del cliente
                </label>
                <input
                  type="text"
                  required
                  value={loanManualCustomerName}
                  onChange={(e) => setLoanManualCustomerName(e.target.value)}
                  placeholder="Ej. Luis Pérez"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Tipo de envase
              </label>
              <select
                value={loanContainerId}
                onChange={(e) => setLoanContainerId(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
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
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Modalidad
                </label>
                <select
                  value={loanKind}
                  onChange={(e) => setLoanKind(e.target.value as 'deposito' | 'prestamo')}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                >
                  <option value="deposito">Deja depósito en garantía</option>
                  <option value="prestamo">Préstamo (fiado casco)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Cantidad
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={loanQty}
                  onChange={(e) => setLoanQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLoanModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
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
