import React, { useState } from 'react';
import {
  Building2,
  CreditCard,
  Landmark,
  Plus,
  Receipt,
  ShoppingBag,
} from 'lucide-react';
import type { AppState, ModuleId, PaymentMethod, Supplier } from '../types/domain';
import {
  computeWeightedAverageCost,
  formatDateShort,
  formatUSD,
  round2,
} from '../utils/accounting';

interface PurchasesExpensesViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onNavigate?: (module: ModuleId) => void;
}

export function PurchasesExpensesView({
  state,
  onUpdateState,
  onNavigate,
}: PurchasesExpensesViewProps) {
  const [tab, setTab] = useState<'compras' | 'gastos' | 'inversiones'>('compras');

  // New purchase modal
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [purSupplierId, setPurSupplierId] = useState(state.suppliers[0]?.id || '');
  const [purProductId, setPurProductId] = useState(state.products[0]?.id || '');
  const [purQty, setPurQty] = useState('');
  const [purUnitCost, setPurUnitCost] = useState('');
  const [purPayType, setPurPayType] = useState<'contado' | 'credito'>('contado');
  const [purMethod, setPurMethod] = useState<PaymentMethod>('efectivo');
  const [purDueDate, setPurDueDate] = useState(
    new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
  );
  const [purNotes, setPurNotes] = useState('');

  // Pay supplier modal
  const [paySupTarget, setPaySupTarget] = useState<Supplier | null>(null);
  const [paySupAmount, setPaySupAmount] = useState('');
  const [paySupMethod, setPaySupMethod] = useState<PaymentMethod>('efectivo');

  // New Expense or Investment form
  const [expCategory, setExpCategory] = useState('Servicios Básicos');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('efectivo');

  // New supplier modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supRuc, setSupRuc] = useState('');
  const [supPhone, setSupPhone] = useState('');

  const todayDate = new Date().toISOString().slice(0, 10);

  const openPurchaseModal = () => {
    const firstSup = state.suppliers[0]?.id || '';
    const firstProd = state.products[0];
    setPurSupplierId(firstSup);
    setPurProductId(firstProd?.id || '');
    setPurQty('');
    setPurUnitCost(firstProd ? String(firstProd.unitCost) : '');
    setPurchaseModalOpen(true);
  };

  const handleCreatePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    const supplier = state.suppliers.find((s) => s.id === purSupplierId);
    const product = state.products.find((p) => p.id === purProductId);
    const qty = Math.max(1, Number(purQty) || 1);
    const cost = Math.max(0, Number(purUnitCost) || 0);
    if (!supplier || !product) return;

    const total = round2(qty * cost);
    const now = new Date().toISOString();
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';
    const purId = `pur_${Date.now()}`;

    onUpdateState((prev) => {
      const nextProducts = prev.products.map((p) => {
        if (p.id !== product.id) return p;
        const newCost =
          prev.config.costingMethod === 'weighted_avg'
            ? computeWeightedAverageCost(p.stockUnits, p.unitCost, qty, cost)
            : round2(cost);
        return {
          ...p,
          stockUnits: round2(p.stockUnits + qty),
          unitCost: newCost,
        };
      });

      const nextSuppliers =
        purPayType === 'credito'
          ? prev.suppliers.map((s) =>
              s.id === supplier.id ? { ...s, balance: round2(s.balance + total) } : s,
            )
          : prev.suppliers;

      const nextCashMovements =
        purPayType === 'contado'
          ? [
              {
                id: `cm_pur_${Date.now()}`,
                sessionId,
                createdAt: now,
                direction: 'egreso' as const,
                origin: 'pago_proveedor' as const,
                method: purMethod,
                amount: total,
                description: `Compra contado · ${supplier.name}`,
                isCustodyDeposit: false,
                refId: purId,
              },
              ...prev.cashMovements,
            ]
          : prev.cashMovements;

      return {
        ...prev,
        products: nextProducts,
        suppliers: nextSuppliers,
        purchases: [
          {
            id: purId,
            supplierId: supplier.id,
            supplierName: supplier.name,
            createdAt: now,
            dueDate: purDueDate,
            paymentType: purPayType,
            paymentMethod: purMethod,
            total,
            paidAmount: purPayType === 'contado' ? total : 0,
            items: [
              {
                productId: product.id,
                productName: product.name,
                quantityUnits: qty,
                unitCost: cost,
                totalCost: total,
              },
            ],
            notes: purNotes.trim(),
          },
          ...prev.purchases,
        ],
        cashMovements: nextCashMovements,
        stockMovements: [
          {
            id: `sm_in_${Date.now()}`,
            productId: product.id,
            productName: product.name,
            createdAt: now,
            type: 'entrada',
            quantityDelta: qty,
            unitCost: cost,
            reason: `Compra a ${supplier.name}`,
          },
          ...prev.stockMovements,
        ],
      };
    });

    setPurchaseModalOpen(false);
    setPurNotes('');
  };

  const handlePaySupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupTarget) return;
    const amt = Math.min(paySupTarget.balance, Math.max(0, Number(paySupAmount) || 0));
    if (amt <= 0) return;

    const now = new Date().toISOString();
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';

    onUpdateState((prev) => ({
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
        },
        ...prev.cashMovements,
      ],
    }));

    setPaySupTarget(null);
    setPaySupAmount('');
  };

  const handleAddExpenseOrInvestment = (
    e: React.FormEvent,
    kind: 'gasto' | 'inversion',
  ) => {
    e.preventDefault();
    const amt = Math.max(0, Number(expAmount) || 0);
    if (amt <= 0 || !expDesc.trim()) return;
    const now = new Date().toISOString();
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';

    onUpdateState((prev) => ({
      ...prev,
      expenses: [
        {
          id: `exp_${Date.now()}`,
          kind,
          category: expCategory,
          description: expDesc.trim(),
          amount: round2(amt),
          method: expMethod,
          createdAt: now,
        },
        ...prev.expenses,
      ],
      cashMovements: [
        {
          id: `cm_exp_${Date.now()}`,
          sessionId,
          createdAt: now,
          direction: 'egreso',
          origin: kind === 'gasto' ? 'gasto_menor' : 'retiro_dueno',
          method: expMethod,
          amount: round2(amt),
          description: `${kind === 'gasto' ? 'Gasto' : 'Inversión'} (${expCategory}): ${expDesc.trim()}`,
          isCustodyDeposit: false,
        },
        ...prev.cashMovements,
      ],
    }));
    setExpDesc('');
    setExpAmount('');
  };

  const handleCreateSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    const id = `sup_${Date.now()}`;
    onUpdateState((prev) => ({
      ...prev,
      suppliers: [
        ...prev.suppliers,
        {
          id,
          name: supName.trim(),
          ruc: supRuc.trim(),
          phone: supPhone.trim(),
          balance: 0,
        },
      ],
    }));
    setPurSupplierId(id);
    setSupModalOpen(false);
    setSupName('');
    setSupRuc('');
    setSupPhone('');
  };

  const expenseRows = state.expenses.filter(
    (e) => e.kind === (tab === 'inversiones' ? 'inversion' : 'gasto'),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Compras, Proveedores, Gastos e Inversiones
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Separa mercadería, gastos diarios e inversiones de capital para mantener exacta tu ganancia mensual
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSupModalOpen(true)}
            className="px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            + Nuevo Proveedor
          </button>
          <button
            type="button"
            onClick={openPurchaseModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar Compra</span>
          </button>
        </div>
      </div>

      {/* 3-way Tab Selector */}
      <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl w-fit max-w-full overflow-x-auto">
        {[
          { id: 'compras', label: 'Compras y Proveedores', icon: ShoppingBag },
          { id: 'gastos', label: 'Gastos Operativos', icon: Receipt },
          { id: 'inversiones', label: 'Inversiones de Capital', icon: Landmark },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id as 'compras' | 'gastos' | 'inversiones');
                setExpCategory(t.id === 'inversiones' ? 'Refrigeración' : 'Servicios Básicos');
              }}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'compras' ? (
        <div className="space-y-6">
          {/* Suppliers Payables */}
          {state.suppliers.length === 0 ? (
            <div className="bg-white dark:bg-[#1C1917] border border-dashed border-stone-300 dark:border-stone-700 rounded-2xl p-8 text-center space-y-2.5">
              <Building2 className="w-9 h-9 text-stone-300 dark:text-stone-700 mx-auto" />
              <p className="text-sm font-semibold">Aún no tienes proveedores registrados</p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Agrega tus distribuidores de cerveza, licor o hielo para registrar compras al contado o a crédito.
              </p>
              <button
                type="button"
                onClick={() => setSupModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar primer proveedor</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {state.suppliers.map((sup) => (
                <div
                  key={sup.id}
                  className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-base font-bold font-display flex items-center gap-2 truncate">
                      <Building2 className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span className="truncate">{sup.name}</span>
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 font-mono">
                      RUC: {sup.ruc || '—'} · Tel: {sup.phone || '—'}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1.5">
                    <p className="text-lg font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
                      {formatUSD(sup.balance)}
                    </p>
                    {sup.balance > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaySupTarget(sup);
                          setPaySupAmount(sup.balance.toFixed(2));
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium inline-flex items-center gap-1"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>Abonar</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Purchases History */}
          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800">
              <h3 className="text-base font-semibold font-display">
                Historial de Compras de Mercadería
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 border-b border-stone-200 dark:border-stone-800">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Fecha</th>
                    <th className="text-left px-4 py-3 font-medium">Proveedor</th>
                    <th className="text-left px-4 py-3 font-medium">Detalle</th>
                    <th className="text-left px-4 py-3 font-medium">Condición</th>
                    <th className="text-right px-4 py-3 font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
                  {state.purchases.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-stone-500">
                        Aún no has registrado compras de mercadería.
                      </td>
                    </tr>
                  ) : (
                    state.purchases.map((pur) => {
                      const overdue =
                        pur.paymentType === 'credito' &&
                        pur.paidAmount < pur.total &&
                        pur.dueDate < todayDate;
                      return (
                        <tr key={pur.id}>
                          <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                            {formatDateShort(pur.createdAt)}
                          </td>
                          <td className="px-4 py-3 font-semibold">{pur.supplierName}</td>
                          <td className="px-4 py-3 text-stone-600 dark:text-stone-400">
                            {pur.items.map((i) => `${i.quantityUnits}x ${i.productName}`).join(', ')}
                          </td>
                          <td className="px-4 py-3">
                            {pur.paymentType === 'credito' ? (
                              <span className={overdue ? 'text-red-700 dark:text-red-400 font-semibold' : ''}>
                                Crédito · Vence {pur.dueDate}
                                {overdue ? ' (Vencida)' : ''}
                              </span>
                            ) : (
                              'Contado'
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                            {formatUSD(pur.total)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) =>
              handleAddExpenseOrInvestment(e, tab === 'inversiones' ? 'inversion' : 'gasto')
            }
            className="lg:col-span-4 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4"
          >
            <h3 className="text-base font-semibold font-display">
              {tab === 'inversiones'
                ? 'Nueva Inversión de Capital'
                : 'Nuevo Gasto Operativo'}
            </h3>
            <p className="text-xs text-stone-500">
              {tab === 'inversiones'
                ? 'Activos duraderos (congeladores, mesas, letreros). No reducen la ganancia operativa del día.'
                : 'Gastos del día a día (alquiler, luz, agua, internet, hielo, limpieza, comisiones).'}
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Categoría</label>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              >
                {tab === 'inversiones' ? (
                  <>
                    <option value="Refrigeración">Refrigeradores / Congeladores</option>
                    <option value="Mobiliario">Mesas y Sillas</option>
                    <option value="Adecuaciones">Letreros y Mejoras del Local</option>
                    <option value="Equipos POS">Equipos / Impresora</option>
                  </>
                ) : (
                  <>
                    <option value="Alquiler">Alquiler</option>
                    <option value="Servicios Básicos">Luz / Agua / Internet</option>
                    <option value="Limpieza e Insumos">Limpieza / Hielo / Insumos</option>
                    <option value="Comisiones y Publicidad">Comisiones / Publicidad</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Descripción</label>
              <input
                type="text"
                required
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder={
                  tab === 'inversiones' ? 'Ej. Vitrina enfriadora 2 puertas' : 'Ej. Pago planilla agua'
                }
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Monto ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Pagado con</label>
                <select
                  value={expMethod}
                  onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="tarjeta">Tarjeta</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
            >
              Guardar Registro
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800">
              <h3 className="text-base font-semibold font-display">
                {tab === 'inversiones'
                  ? 'Inversiones de Capital Registradas'
                  : 'Gastos Operativos Registrados'}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 border-b border-stone-200 dark:border-stone-800">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Fecha</th>
                    <th className="text-left px-4 py-3 font-medium">Categoría</th>
                    <th className="text-left px-4 py-3 font-medium">Descripción</th>
                    <th className="text-left px-4 py-3 font-medium">Medio</th>
                    <th className="text-right px-4 py-3 font-medium">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
                  {expenseRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-stone-500">
                        {tab === 'inversiones'
                          ? 'Aún no has registrado inversiones de capital.'
                          : 'Aún no has registrado gastos operativos.'}
                      </td>
                    </tr>
                  ) : (
                    expenseRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                          {formatDateShort(row.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-medium">{row.category}</td>
                        <td className="px-4 py-3">{row.description}</td>
                        <td className="px-4 py-3 capitalize text-stone-500">{row.method}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                          {formatUSD(row.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* New Purchase Modal */}
      {purchaseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePurchase}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-3"
          >
            <h3 className="text-lg font-bold font-display">Registrar Compra de Mercadería</h3>
            {state.suppliers.length === 0 || state.products.length === 0 ? (
              <div className="space-y-3 py-2 text-xs text-stone-600 dark:text-stone-400">
                <p>
                  Para registrar una compra necesitas tener al menos <strong>1 proveedor</strong> y <strong>1 producto</strong> creados.
                </p>
                <div className="flex flex-wrap gap-2">
                  {state.suppliers.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPurchaseModalOpen(false);
                        setSupModalOpen(true);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-700 text-white font-semibold"
                    >
                      + Crear proveedor
                    </button>
                  )}
                  {state.products.length === 0 && onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setPurchaseModalOpen(false);
                        onNavigate('inventory');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-700 text-white font-semibold"
                    >
                      + Ir a Inventario
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPurchaseModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs text-stone-500">
                  Recalcula el costo unitario según método ({state.config.costingMethod === 'weighted_avg' ? 'Promedio ponderado' : 'Último costo'}) y suma al stock base.
                </p>
                <div>
                  <label className="block text-xs font-medium mb-1">Proveedor</label>
                  <select
                    value={purSupplierId}
                    onChange={(e) => setPurSupplierId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                  >
                    {state.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Producto</label>
                  <select
                    value={purProductId}
                    onChange={(e) => {
                      setPurProductId(e.target.value);
                      const found = state.products.find((p) => p.id === e.target.value);
                      if (found) setPurUnitCost(String(found.unitCost));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                  >
                    {state.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Stock actual: {p.stockUnits})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium mb-1">Cantidad (unidades base)</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={purQty}
                      onChange={(e) => setPurQty(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Costo unitario ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      required
                      value={purUnitCost}
                      onChange={(e) => setPurUnitCost(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium mb-1">Condición de pago</label>
                    <select
                      value={purPayType}
                      onChange={(e) => setPurPayType(e.target.value as 'contado' | 'credito')}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                    >
                      <option value="contado">Contado</option>
                      <option value="credito">Crédito (Cuenta por pagar)</option>
                    </select>
                  </div>
                  {purPayType === 'contado' ? (
                    <div>
                      <label className="block text-xs font-medium mb-1">Medio</label>
                      <select
                        value={purMethod}
                        onChange={(e) => setPurMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                      >
                        <option value="efectivo">Efectivo</option>
                        <option value="transferencia">Transferencia</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium mb-1">Fecha vencimiento</label>
                      <input
                        type="date"
                        value={purDueDate}
                        onChange={(e) => setPurDueDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
                      />
                    </div>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900 text-xs flex justify-between font-semibold">
                  <span>Total compra:</span>
                  <span className="font-mono tabular-nums">
                    {formatUSD((Number(purQty) || 0) * (Number(purUnitCost) || 0))}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPurchaseModalOpen(false)}
                    className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-semibold"
                  >
                    Guardar Compra
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* Pay Supplier Modal */}
      {paySupTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handlePaySupplier}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-sm w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">Abonar a {paySupTarget.name}</h3>
            <p className="text-xs text-stone-500">
              Saldo pendiente: <strong className="font-mono">{formatUSD(paySupTarget.balance)}</strong>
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
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Método de pago</label>
              <select
                value={paySupMethod}
                onChange={(e) => setPaySupMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              >
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPaySupTarget(null)}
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

      {/* New Supplier Modal */}
      {supModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSupplier}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-sm w-full p-5 space-y-3"
          >
            <h3 className="text-lg font-bold font-display">Nuevo Proveedor</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Nombre / Razón social</label>
              <input
                type="text"
                required
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">RUC</label>
              <input
                type="text"
                value={supRuc}
                onChange={(e) => setSupRuc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Teléfono</label>
              <input
                type="text"
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-sm"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-semibold"
              >
                Guardar Proveedor
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
