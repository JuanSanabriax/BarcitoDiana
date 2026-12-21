import React, { useMemo, useState } from 'react';
import {
  Building2,
  Edit3,
  Eye,
  Landmark,
  Plus,
  Receipt,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  AppState,
  ExpenseOrInvestment,
  ModuleId,
  PaymentMethod,
  Purchase,
  TransferVerificationStatus,
} from '../types/domain';
import {
  appendAuditLog,
  computeWeightedAverageCost,
  deleteExpenseFromState,
  deletePurchaseFromState,
  formatDateShort,
  formatUSD,
  resolveBusinessBankNames,
  round2,
  updateExpenseInState,
  updatePurchaseInState,
} from '../utils/accounting';
import { DataTableShell, type TableColumn } from './DataTableShell';
import { ImagePickerField } from './ImagePickerField';
import type { LightboxPayload } from './MediaLightboxModal';
import { useUiFeedback } from './ToastContext';

interface PurchasesExpensesViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNavigate?: (module: ModuleId) => void;
}

export function PurchasesExpensesView({
  state,
  onUpdateState,
  onOpenLightbox,
  onNavigate,
}: PurchasesExpensesViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const [tab, setTab] = useState<'compras' | 'gastos' | 'inversiones'>('compras');
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [expenseSearch, setExpenseSearch] = useState('');

  const businessBanks = useMemo(() => resolveBusinessBankNames(state), [state]);
  const defaultBank = businessBanks[0] || 'Banco Pichincha';

  // Create / Edit purchase modal
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<Purchase | null>(null);
  const [purSupplierId, setPurSupplierId] = useState(state.suppliers[0]?.id || '');
  const [purProductId, setPurProductId] = useState(state.products[0]?.id || '');
  const [purQty, setPurQty] = useState('');
  const [purUnitCost, setPurUnitCost] = useState('');
  const [purPayType, setPurPayType] = useState<'contado' | 'credito'>('contado');
  const [purMethod, setPurMethod] = useState<PaymentMethod>('efectivo');
  const [purDueDate, setPurDueDate] = useState(
    new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
  );
  const [purBank, setPurBank] = useState(defaultBank);
  const [purRef, setPurRef] = useState('');
  const [purMediaId, setPurMediaId] = useState<string | undefined>(undefined);
  const [purNotes, setPurNotes] = useState('');

  // Create Expense / Investment form
  const [expCategory, setExpCategory] = useState('Servicios Básicos');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('efectivo');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expBank, setExpBank] = useState(defaultBank);
  const [expRef, setExpRef] = useState('');
  const [expMediaId, setExpMediaId] = useState<string | undefined>(undefined);
  const [expRecurring, setExpRecurring] = useState(false);

  // Edit Expense / Investment modal
  const [editingExpense, setEditingExpense] = useState<ExpenseOrInvestment | null>(null);
  const [editExpCat, setEditExpCat] = useState('');
  const [editExpDesc, setEditExpDesc] = useState('');
  const [editExpAmount, setEditExpAmount] = useState('');
  const [editExpMethod, setEditExpMethod] = useState<PaymentMethod>('efectivo');
  const [editExpDate, setEditExpDate] = useState('');
  const [editExpBank, setEditExpBank] = useState(defaultBank);
  const [editExpRef, setEditExpRef] = useState('');
  const [editExpMediaId, setEditExpMediaId] = useState<string | undefined>(undefined);
  const [editExpRecurring, setEditExpRecurring] = useState(false);
  const [editExpTrStatus, setEditExpTrStatus] =
    useState<TransferVerificationStatus>('verificado');

  const QUICK_EXPENSE_PRESETS = [
    { label: 'Luz', category: 'Servicios Básicos', desc: 'Planilla de Luz', recurring: true },
    { label: 'Agua', category: 'Servicios Básicos', desc: 'Planilla de Agua', recurring: true },
    { label: 'Internet', category: 'Servicios Básicos', desc: 'Internet / WiFi', recurring: true },
    { label: 'Arriendo', category: 'Alquiler', desc: 'Arriendo del local', recurring: true },
    { label: 'Hielo / Compras', category: 'Limpieza e Insumos', desc: 'Hielo y compras', recurring: false },
    { label: 'Otros', category: 'Limpieza e Insumos', desc: 'Gasto vario del bar', recurring: false },
  ];

  const todayDate = new Date().toISOString().slice(0, 10);

  const openNewPurchaseModal = () => {
    const firstSup = state.suppliers[0]?.id || '';
    const firstProd = state.products[0];
    setEditingPurchase(null);
    setPurSupplierId(firstSup);
    setPurProductId(firstProd?.id || '');
    setPurQty('');
    setPurUnitCost(firstProd ? String(firstProd.unitCost) : '');
    setPurPayType('contado');
    setPurMethod('efectivo');
    setPurDueDate(new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10));
    setPurBank(defaultBank);
    setPurRef('');
    setPurMediaId(undefined);
    setPurNotes('');
    setPurchaseModalOpen(true);
  };

  const openEditPurchaseModal = (pur: Purchase) => {
    const firstItem = pur.items[0];
    setEditingPurchase(pur);
    setPurSupplierId(pur.supplierId);
    setPurProductId(firstItem?.productId || state.products[0]?.id || '');
    setPurQty(firstItem ? String(firstItem.quantityUnits) : '1');
    setPurUnitCost(firstItem ? String(firstItem.unitCost) : '0');
    setPurPayType(pur.paymentType);
    setPurMethod(pur.paymentMethod || 'efectivo');
    setPurDueDate(pur.dueDate || todayDate);
    setPurBank(pur.bankName || defaultBank);
    setPurRef(pur.transferRef || '');
    setPurMediaId(pur.transferMediaId);
    setPurNotes(pur.notes || '');
    setPurchaseModalOpen(true);
  };

  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    const supplier = state.suppliers.find((s) => s.id === purSupplierId);
    const product = state.products.find((p) => p.id === purProductId);
    const qty = Math.max(1, Number(purQty) || 1);
    const cost = Math.max(0, Number(purUnitCost) || 0);
    if (!supplier || !product) return;

    const total = round2(qty * cost);
    const now = new Date().toISOString();

    if (editingPurchase) {
      const updated: Purchase = {
        ...editingPurchase,
        supplierId: supplier.id,
        supplierName: supplier.name,
        dueDate: purDueDate,
        paymentType: purPayType,
        paymentMethod: purPayType === 'contado' ? purMethod : editingPurchase.paymentMethod,
        total,
        paidAmount:
          purPayType === 'contado'
            ? total
            : Math.min(total, editingPurchase.paidAmount),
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
        ...(purPayType === 'contado' && purMethod === 'transferencia'
          ? {
              bankName: purBank,
              transferRef: purRef.trim(),
              transferMediaId: purMediaId,
              transferStatus: editingPurchase.transferStatus || 'verificado',
            }
          : {}),
      };
      onUpdateState((prev) => updatePurchaseInState(prev, editingPurchase.id, updated));
      showToast('Compra actualizada con recálculo de stock y saldo', 'success');
      setPurchaseModalOpen(false);
      return;
    }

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
                ...(purMethod === 'transferencia'
                  ? {
                      bankName: purBank,
                      transferRef: purRef.trim(),
                      transferMediaId: purMediaId,
                      transferStatus: 'verificado' as const,
                    }
                  : {}),
              },
              ...prev.cashMovements,
            ]
          : prev.cashMovements;

      return appendAuditLog(
        {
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
              ...(purPayType === 'contado' && purMethod === 'transferencia'
                ? {
                    bankName: purBank,
                    transferRef: purRef.trim(),
                    transferMediaId: purMediaId,
                    transferStatus: 'verificado' as const,
                  }
                : {}),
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
        },
        {
          action: 'crear',
          entity: 'Compra',
          detail: `Compra a ${supplier.name}: ${qty}x ${product.name} (${formatUSD(total)})`,
        },
      );
    });

    showToast('Compra registrada y stock actualizado', 'success');
    setPurchaseModalOpen(false);
    setPurNotes('');
  };

  const handleDeletePurchase = async (pur: Purchase) => {
    const ok = await confirm({
      title: `Eliminar compra a ${pur.supplierName}`,
      message: `Se revertirá la entrada de inventario (${pur.items.map((i) => `${i.quantityUnits}x ${i.productName}`).join(', ')}) y su saldo/movimiento de caja por ${formatUSD(pur.total)}.`,
      confirmLabel: 'Eliminar compra',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => deletePurchaseFromState(prev, pur.id, true));
    showToast('Compra eliminada y stock ajustado', 'info');
  };

  const handleAddExpenseOrInvestment = (
    e: React.FormEvent,
    kind: 'gasto' | 'inversion',
  ) => {
    e.preventDefault();
    const amt = Math.max(0, Number(expAmount) || 0);
    if (amt <= 0 || !expDesc.trim()) return;
    const now = expDate ? `${expDate}T12:00:00.000Z` : new Date().toISOString();
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'sess_hoy';
    const expId = `exp_${Date.now()}`;

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          expenses: [
            {
              id: expId,
              kind,
              category: expCategory,
              description: expDesc.trim(),
              amount: round2(amt),
              method: expMethod,
              createdAt: now,
              isRecurringMonthly: kind === 'gasto' ? expRecurring : false,
              ...(expMethod === 'transferencia'
                ? {
                    bankName: expBank,
                    transferRef: expRef.trim(),
                    transferMediaId: expMediaId,
                    transferStatus: 'verificado' as const,
                  }
                : {}),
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
              refId: expId,
              ...(expMethod === 'transferencia'
                ? {
                    bankName: expBank,
                    transferRef: expRef.trim(),
                    transferMediaId: expMediaId,
                    transferStatus: 'verificado' as const,
                  }
                : {}),
            },
            ...prev.cashMovements,
          ],
        },
        {
          action: 'crear',
          entity: kind === 'gasto' ? 'Gasto Operativo' : 'Inversión',
          detail: `Registrado ${expDesc.trim()} (${formatUSD(amt)})`,
        },
      ),
    );
    showToast(
      kind === 'gasto' ? 'Gasto operativo guardado' : 'Inversión registrada',
      'success',
    );
    setExpDesc('');
    setExpAmount('');
    setExpRef('');
    setExpMediaId(undefined);
    setExpRecurring(false);
  };

  const openEditExpenseModal = (row: ExpenseOrInvestment) => {
    setEditingExpense(row);
    setEditExpCat(row.category);
    setEditExpDesc(row.description);
    setEditExpAmount(String(row.amount));
    setEditExpMethod(row.method);
    setEditExpDate(row.createdAt.slice(0, 10));
    setEditExpBank(row.bankName || defaultBank);
    setEditExpRef(row.transferRef || '');
    setEditExpMediaId(row.transferMediaId);
    setEditExpRecurring(Boolean(row.isRecurringMonthly));
    setEditExpTrStatus(row.transferStatus || 'verificado');
  };

  const handleSaveExpenseEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExpense) return;
    const amt = round2(Math.max(0.01, Number(editExpAmount) || 0));
    const updated: ExpenseOrInvestment = {
      ...editingExpense,
      category: editExpCat.trim() || editingExpense.category,
      description: editExpDesc.trim() || editingExpense.description,
      amount: amt,
      method: editExpMethod,
      createdAt: editExpDate ? `${editExpDate}T12:00:00.000Z` : editingExpense.createdAt,
      isRecurringMonthly: editingExpense.kind === 'gasto' ? editExpRecurring : false,
      ...(editExpMethod === 'transferencia'
        ? {
            bankName: editExpBank,
            transferRef: editExpRef.trim(),
            transferMediaId: editExpMediaId,
            transferStatus: editExpTrStatus,
          }
        : {
            bankName: undefined,
            transferRef: undefined,
            transferMediaId: undefined,
            transferStatus: undefined,
          }),
    };
    onUpdateState((prev) => updateExpenseInState(prev, editingExpense.id, updated));
    showToast('Registro actualizado correctamente', 'success');
    setEditingExpense(null);
  };

  const handleDeleteExpense = async (row: ExpenseOrInvestment) => {
    const ok = await confirm({
      title: `Eliminar "${row.description}"`,
      message: `Se eliminará este registro de ${formatUSD(row.amount)} y se ajustarán los reportes y movimientos asociados.`,
      confirmLabel: 'Eliminar registro',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => deleteExpenseFromState(prev, row.id));
    showToast(`"${row.description}" eliminado`, 'info');
  };

  const filteredPurchases = useMemo(() => {
    const q = purchaseSearch.trim().toLowerCase();
    if (!q) return state.purchases;
    return state.purchases.filter(
      (pur) =>
        pur.supplierName.toLowerCase().includes(q) ||
        pur.items.some((i) => i.productName.toLowerCase().includes(q)) ||
        (pur.transferRef || '').toLowerCase().includes(q),
    );
  }, [state.purchases, purchaseSearch]);

  const expenseRows = useMemo(() => {
    const kindTarget = tab === 'inversiones' ? 'inversion' : 'gasto';
    const q = expenseSearch.trim().toLowerCase();
    return state.expenses.filter((e) => {
      if (e.kind !== kindTarget) return false;
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.bankName || '').toLowerCase().includes(q)
      );
    });
  }, [state.expenses, tab, expenseSearch]);

  const totalPayables = useMemo(
    () => state.suppliers.reduce((sum, s) => sum + s.balance, 0),
    [state.suppliers],
  );

  const purchaseColumns: TableColumn<Purchase>[] = [
    {
      key: 'fecha',
      header: 'Fecha',
      sortValue: (p) => p.createdAt,
      render: (p) => (
        <span className="text-[#71717A] dark:text-[#A1A1AA] whitespace-nowrap font-mono tabular-nums">
          {formatDateShort(p.createdAt)}
        </span>
      ),
    },
    {
      key: 'proveedor',
      header: 'Proveedor',
      sortValue: (p) => p.supplierName,
      render: (p) => (
        <span className="font-medium text-[#18181B] dark:text-[#FAFAFA]">{p.supplierName}</span>
      ),
    },
    {
      key: 'detalle',
      header: 'Detalle',
      render: (p) => (
        <span className="text-[#52525B] dark:text-[#A1A1AA]">
          {p.items.map((i) => `${i.quantityUnits}x ${i.productName}`).join(', ')}
        </span>
      ),
    },
    {
      key: 'pago',
      header: 'Condición / Pago',
      render: (p) => {
        const overdue =
          p.paymentType === 'credito' && p.paidAmount < p.total && p.dueDate < todayDate;
        if (p.paymentType === 'credito') {
          return (
            <span className={overdue ? 'text-red-700 dark:text-red-400 font-medium' : 'text-[#52525B] dark:text-[#A1A1AA]'}>
              Crédito · Vence {p.dueDate}
              {overdue ? ' · Vencida' : ''}
            </span>
          );
        }
        return (
          <span className="capitalize text-[#52525B] dark:text-[#A1A1AA]">
            Contado · {p.paymentMethod || 'efectivo'}
            {p.bankName ? ` · ${p.bankName}` : ''}
            {p.transferRef ? ` · ${p.transferRef}` : ''}
          </span>
        );
      },
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (p) => p.total,
      render: (p) => (
        <span className="font-mono tabular-nums font-semibold text-[#18181B] dark:text-[#FAFAFA]">
          {formatUSD(p.total)}
        </span>
      ),
    },
    {
      key: 'acciones',
      header: 'Acciones',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          {p.transferMediaId && (
            <button
              type="button"
              onClick={() =>
                onOpenLightbox({
                  title: `Comprobante Compra · ${p.supplierName}`,
                  subtitle: `${p.bankName || 'Banco'} · ${formatUSD(p.total)}`,
                  mediaId: p.transferMediaId,
                })
              }
              aria-label={`Ver comprobante compra a ${p.supplierName}`}
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => openEditPurchaseModal(p)}
            aria-label={`Editar compra a ${p.supplierName}`}
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleDeletePurchase(p)}
            aria-label={`Eliminar compra a ${p.supplierName}`}
            className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const expenseColumns: TableColumn<ExpenseOrInvestment>[] = [
    {
      key: 'fecha',
      header: 'Fecha',
      sortValue: (r) => r.createdAt,
      render: (r) => (
        <span className="text-[#71717A] dark:text-[#A1A1AA] whitespace-nowrap font-mono tabular-nums">
          {formatDateShort(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'categoria',
      header: 'Categoría',
      sortValue: (r) => r.category,
      render: (r) => (
        <span className="text-[#52525B] dark:text-[#A1A1AA]">{r.category}</span>
      ),
    },
    {
      key: 'descripcion',
      header: 'Descripción',
      sortValue: (r) => r.description,
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-[#18181B] dark:text-[#FAFAFA]">{r.description}</span>
          {r.isRecurringMonthly && (
            <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#9A6B12]/12 dark:bg-[#D4AF37]/15 text-[#9A6B12] dark:text-[#F5D77F] border border-[#9A6B12]/25 dark:border-[#D4AF37]/30">
              Mensual
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'medio',
      header: 'Medio',
      render: (r) => (
        <span className="capitalize text-[#52525B] dark:text-[#A1A1AA]">
          {r.method}
          {r.bankName ? ` · ${r.bankName}` : ''}
        </span>
      ),
    },
    {
      key: 'monto',
      header: 'Monto',
      align: 'right',
      sortValue: (r) => r.amount,
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold text-[#18181B] dark:text-[#FAFAFA]">
          {formatUSD(r.amount)}
        </span>
      ),
    },
    {
      key: 'acciones',
      header: 'Acciones',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          {r.transferMediaId && (
            <button
              type="button"
              onClick={() =>
                onOpenLightbox({
                  title: `Comprobante · ${r.description}`,
                  subtitle: `${r.bankName || 'Banco'} · ${formatUSD(r.amount)}`,
                  mediaId: r.transferMediaId,
                })
              }
              aria-label={`Ver comprobante de ${r.description}`}
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA]"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => openEditExpenseModal(r)}
            aria-label={`Editar ${r.description}`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#18181B] dark:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <Edit3 className="w-3 h-3" />
            <span>Editar</span>
          </button>
          <button
            type="button"
            onClick={() => handleDeleteExpense(r)}
            aria-label={`Eliminar ${r.description}`}
            className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const renderBankSelect = (value: string, onChange: (v: string) => void) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Banco de transferencia"
      className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs text-[#18181B] dark:text-[#FAFAFA] focus:outline-none focus:border-[#9A3412]"
    >
      {businessBanks.map((b) => (
        <option key={b} value={b}>
          {b}
        </option>
      ))}
      {value && !businessBanks.includes(value) && <option value={value}>{value}</option>}
    </select>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display tracking-tight text-[#18181B] dark:text-[#FAFAFA]">
            Compras, Gastos e Inversiones
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Registra compras de mercadería, gastos operativos e inversiones de capital con respaldo bancario
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] whitespace-nowrap"
            >
              <Truck className="w-3.5 h-3.5 text-[#9A3412] dark:text-[#D97706]" />
              <span>Ir a Proveedores</span>
            </button>
          )}
          <button
            type="button"
            onClick={openNewPurchaseModal}
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar Compra</span>
          </button>
        </div>
      </div>

      {/* 3-way Tab Selector */}
      <div className="surface-card inline-flex items-center gap-1 p-1 rounded-xl max-w-full overflow-x-auto">
        {[
          { id: 'compras', label: `Compras (${state.purchases.length})`, icon: ShoppingBag },
          { id: 'gastos', label: 'Gastos Operativos', icon: Receipt },
          { id: 'inversiones', label: 'Inversiones de Capital', icon: Landmark },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id as 'compras' | 'gastos' | 'inversiones');
                setExpCategory(t.id === 'inversiones' ? 'Refrigeración' : 'Servicios Básicos');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                active
                  ? 'btn-primary'
                  : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#F5D77F]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'compras' ? (
        <div className="space-y-4">
          {state.suppliers.length === 0 ? (
            <div className="bg-white dark:bg-[#141416] border border-dashed border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-8 text-center space-y-2.5">
              <Building2 className="w-8 h-8 text-[#71717A] mx-auto" />
              <p className="text-sm font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                Aún no tienes proveedores registrados
              </p>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Crea tus distribuidores en el módulo Proveedores para registrar compras al contado o a crédito.
              </p>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('suppliers')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Ir a Proveedores</span>
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#52525B] dark:text-[#A1A1AA]">
                <Truck className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
                <span>
                  <strong className="font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                    {state.suppliers.length}
                  </strong>{' '}
                  proveedores activos · Saldo total por pagar:{' '}
                  <strong className="font-mono tabular-nums text-red-700 dark:text-red-400">
                    {formatUSD(totalPayables)}
                  </strong>
                </span>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('suppliers')}
                  className="text-xs font-medium text-[#9A3412] dark:text-[#D97706] hover:underline"
                >
                  Gestionar proveedores y abonos
                </button>
              )}
            </div>
          )}

          <DataTableShell
            rows={filteredPurchases}
            columns={purchaseColumns}
            rowKey={(p) => p.id}
            searchQuery={purchaseSearch}
            onSearchChange={setPurchaseSearch}
            searchPlaceholder="Buscar por proveedor, producto o referencia..."
            defaultSort={{ key: 'fecha', dir: 'desc' }}
            emptyTitle="Aún no has registrado compras de mercadería"
            emptyDescription="Las compras actualizan inventario, costo promedio y cuentas por pagar automáticamente."
            emptyAction={
              state.suppliers.length > 0 && state.products.length > 0
                ? { label: 'Registrar primera compra', onClick: openNewPurchaseModal }
                : undefined
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={(e) =>
              handleAddExpenseOrInvestment(e, tab === 'inversiones' ? 'inversion' : 'gasto')
            }
            className="lg:col-span-4 surface-card rounded-xl p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#F5D77F]">
              {tab === 'inversiones'
                ? 'Nueva Inversión de Capital'
                : 'Nuevo Gasto Operativo'}
            </h3>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              {tab === 'inversiones'
                ? 'Activos duraderos (congeladores, mesas, letreros). No reducen la ganancia operativa del día.'
                : 'Gastos del día a día (alquiler, servicios, hielo, limpieza, comisiones).'}
            </p>
            {tab === 'gastos' && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[#71717A] dark:text-[#A1A1AA] uppercase tracking-wide">
                  Botones rápidos (1 toque)
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUICK_EXPENSE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setExpCategory(preset.category);
                        setExpDesc(preset.desc);
                        setExpRecurring(preset.recurring);
                      }}
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-all ${
                        expDesc === preset.desc
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9A6B12] dark:text-[#F5D77F]'
                          : 'border-black/10 dark:border-white/10 bg-[#FAFAFA] dark:bg-[#0A0A0C] text-[#52525B] dark:text-[#D4D4D8] hover:border-[#D4AF37]/50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Categoría
                </label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                >
                  {tab === 'inversiones' ? (
                    <>
                      <option value="Refrigeración">Refrigeradores / Congeladores</option>
                      <option value="Mobiliario">Mesas y Sillas</option>
                      <option value="Adecuaciones">Letreros y Mejoras</option>
                      <option value="Equipos POS">Equipos / Impresora</option>
                    </>
                  ) : (
                    <>
                      <option value="Alquiler">Alquiler</option>
                      <option value="Personal / Nómina">Personal / Nómina</option>
                      <option value="Servicios Básicos">Servicios Básicos</option>
                      <option value="Limpieza e Insumos">Limpieza / Hielo</option>
                      <option value="Comisiones y Publicidad">Comisiones / Publicidad</option>
                    </>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Fecha
                </label>
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Descripción
              </label>
              <input
                type="text"
                required
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder={
                  tab === 'inversiones' ? 'Ej. Vitrina enfriadora 2 puertas' : 'Ej. Pago planilla agua'
                }
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Monto ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Pagado con
                </label>
                <select
                  value={expMethod}
                  onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="tarjeta">Tarjeta</option>
                </select>
              </div>
            </div>

            {expMethod === 'transferencia' && (
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {renderBankSelect(expBank, setExpBank)}
                  <input
                    type="text"
                    value={expRef}
                    onChange={(e) => setExpRef(e.target.value)}
                    placeholder="N° Comprobante"
                    className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
                  />
                </div>
                <ImagePickerField
                  label="Captura de transferencia"
                  kind="transfer"
                  mediaId={expMediaId}
                  onChange={(next) => setExpMediaId(next.mediaId)}
                  compact
                />
              </div>
            )}

            {tab === 'gastos' && (
              <label className="flex items-center gap-2 text-xs font-medium text-[#18181B] dark:text-[#E4E4E7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={expRecurring}
                  onChange={(e) => setExpRecurring(e.target.checked)}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
                <span>Gasto recurrente mensual</span>
              </label>
            )}

            <button
              type="submit"
              className="btn-primary w-full py-2.5 rounded-xl text-xs font-semibold"
            >
              Guardar Registro
            </button>
          </form>

          <div className="lg:col-span-8">
            <DataTableShell
              rows={expenseRows}
              columns={expenseColumns}
              rowKey={(r) => r.id}
              searchQuery={expenseSearch}
              onSearchChange={setExpenseSearch}
              searchPlaceholder="Buscar por descripción, categoría o banco..."
              toolbarRight={
                <span className="font-mono tabular-nums text-xs font-semibold text-[#9A3412] dark:text-[#D97706]">
                  Total: {formatUSD(expenseRows.reduce((a, r) => a + r.amount, 0))}
                </span>
              }
              defaultSort={{ key: 'fecha', dir: 'desc' }}
              emptyTitle={
                tab === 'inversiones'
                  ? 'Aún no has registrado inversiones de capital'
                  : 'Aún no has registrado gastos operativos'
              }
              emptyDescription="Usa el formulario de la izquierda para agregar registros."
            />
          </div>
        </div>
      )}

      {/* Purchase Create / Edit Modal */}
      {purchaseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePurchase}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full max-h-[92vh] overflow-y-auto p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-2.5">
              <h3 className="text-base font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                {editingPurchase ? 'Editar Compra de Mercadería' : 'Registrar Compra de Mercadería'}
              </h3>
              <button
                type="button"
                onClick={() => setPurchaseModalOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md text-[#71717A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {state.suppliers.length === 0 || state.products.length === 0 ? (
              <div className="space-y-3 py-2 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                <p>
                  Para registrar una compra necesitas tener al menos <strong>1 proveedor</strong> y{' '}
                  <strong>1 producto</strong> creados.
                </p>
                <div className="flex flex-wrap gap-2">
                  {state.suppliers.length === 0 && onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setPurchaseModalOpen(false);
                        onNavigate('suppliers');
                      }}
                      className="px-3.5 py-2 rounded-md bg-[#9A3412] text-white font-medium"
                    >
                      Ir a Proveedores
                    </button>
                  )}
                  {state.products.length === 0 && onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setPurchaseModalOpen(false);
                        onNavigate('inventory');
                      }}
                      className="px-3.5 py-2 rounded-md bg-[#9A3412] text-white font-medium"
                    >
                      Ir a Inventario
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                    Proveedor
                  </label>
                  <select
                    value={purSupplierId}
                    onChange={(e) => setPurSupplierId(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                  >
                    {state.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                    Producto
                  </label>
                  <select
                    value={purProductId}
                    onChange={(e) => {
                      setPurProductId(e.target.value);
                      const found = state.products.find((p) => p.id === e.target.value);
                      if (found && !editingPurchase) setPurUnitCost(String(found.unitCost));
                    }}
                    className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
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
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Cantidad (unidades)
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={purQty}
                      onChange={(e) => setPurQty(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Costo unitario ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      required
                      value={purUnitCost}
                      onChange={(e) => setPurUnitCost(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                      Condición de pago
                    </label>
                    <select
                      value={purPayType}
                      onChange={(e) => setPurPayType(e.target.value as 'contado' | 'credito')}
                      className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                    >
                      <option value="contado">Contado</option>
                      <option value="credito">Crédito</option>
                    </select>
                  </div>
                  {purPayType === 'contado' ? (
                    <div>
                      <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                        Medio
                      </label>
                      <select
                        value={purMethod}
                        onChange={(e) => setPurMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                      >
                        <option value="efectivo">Efectivo</option>
                        <option value="transferencia">Transferencia</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                        Fecha vencimiento
                      </label>
                      <input
                        type="date"
                        value={purDueDate}
                        onChange={(e) => setPurDueDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                      />
                    </div>
                  )}
                </div>

                {purPayType === 'contado' && purMethod === 'transferencia' && (
                  <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      {renderBankSelect(purBank, setPurBank)}
                      <input
                        type="text"
                        value={purRef}
                        onChange={(e) => setPurRef(e.target.value)}
                        placeholder="N° Referencia"
                        className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs"
                      />
                    </div>
                    <ImagePickerField
                      label="Comprobante de transferencia"
                      kind="transfer"
                      mediaId={purMediaId}
                      onChange={(next) => setPurMediaId(next.mediaId)}
                      compact
                    />
                  </div>
                )}

                <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-xs flex justify-between font-semibold">
                  <span>Total compra:</span>
                  <span className="font-mono tabular-nums">
                    {formatUSD((Number(purQty) || 0) * (Number(purUnitCost) || 0))}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPurchaseModalOpen(false)}
                    className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
                  >
                    {editingPurchase ? 'Guardar Cambios' : 'Guardar Compra'}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* Edit Expense / Investment Modal */}
      {editingExpense && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveExpenseEdit}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full max-h-[92vh] overflow-y-auto p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-2.5">
              <h3 className="text-base font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                Editar {editingExpense.kind === 'gasto' ? 'Gasto Operativo' : 'Inversión'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingExpense(null)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md text-[#71717A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Categoría
                </label>
                <input
                  type="text"
                  required
                  value={editExpCat}
                  onChange={(e) => setEditExpCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Fecha
                </label>
                <input
                  type="date"
                  required
                  value={editExpDate}
                  onChange={(e) => setEditExpDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Descripción *
              </label>
              <input
                type="text"
                required
                value={editExpDesc}
                onChange={(e) => setEditExpDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Monto ($) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={editExpAmount}
                  onChange={(e) => setEditExpAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Método
                </label>
                <select
                  value={editExpMethod}
                  onChange={(e) => setEditExpMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="tarjeta">Tarjeta</option>
                </select>
              </div>
            </div>
            {editExpMethod === 'transferencia' && (
              <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {renderBankSelect(editExpBank, setEditExpBank)}
                  <input
                    type="text"
                    value={editExpRef}
                    onChange={(e) => setEditExpRef(e.target.value)}
                    placeholder="Referencia"
                    className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs"
                  />
                </div>
                <ImagePickerField
                  label="Comprobante de transferencia"
                  kind="transfer"
                  mediaId={editExpMediaId}
                  onChange={(next) => setEditExpMediaId(next.mediaId)}
                  compact
                />
              </div>
            )}
            {editingExpense.kind === 'gasto' && (
              <label className="flex items-center gap-2 text-xs font-medium text-[#18181B] dark:text-[#E4E4E7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editExpRecurring}
                  onChange={(e) => setEditExpRecurring(e.target.checked)}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
                <span>Gasto recurrente mensual</span>
              </label>
            )}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingExpense(null)}
                className="flex-1 py-2 rounded-md border border-black/10 dark:border-white/10 text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn-primary flex-1 py-2 rounded-md text-xs font-semibold"
              >
                Guardar Cambios
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
