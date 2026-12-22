import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Banknote,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Edit3,
  GripVertical,
  History,
  Layers,
  Minus,
  Plus,
  Printer,
  Receipt,
  ScanBarcode,
  Scissors,
  Search,
  ShoppingCart,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  AppState,
  Combo,
  Customer,
  ModuleId,
  Product,
  RestaurantTable,
  Sale,
  SaleLineItem,
} from '../types/domain';
import {
  applySaleToState,
  computeSaleTotals,
  deleteSaleFromState,
  formatDateTime,
  formatUSD,
  resolveBusinessBankNames,
  round2,
  splitTableBillInState,
  voidSaleInState,
} from '../utils/accounting';
import {
  deleteTableFromFirestore,
  saveProductsOrderBatch,
  saveTableToFirestore,
} from '../services/firebaseClient';
import { saveMediaAsset, useMediaUrl } from '../services/mediaService';
import { compressImageFileToDataUrl } from '../services/storage';
import { getDefaultProductImage, sortProductsByOrder } from '../utils/productImages';
import {
  canAddProductUnits,
  formatElapsedTime,
  formatOpenedClock,
  getProductQtyInTable,
  getProductUnitsReservedInTables,
  getRemainingStockUnits,
  getTableItemCount,
  isTableOpenForPos,
  sortTablesNaturally,
} from '../utils/posHelpers';
import { BarcodeScannerModal, playScannerBeep } from './BarcodeScannerModal';
import type { LightboxPayload } from './MediaLightboxModal';
import { OpenTableModal, PreAccountModal, SplitAccountModal } from './PosModals';
import { useUiFeedback } from './ToastContext';

interface PosViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenReceipt: (sale: Sale, initialTab?: 'ticket' | 'ride' | 'xml') => void;
  onOpenLightbox?: (payload: LightboxPayload) => void;
  onNavigate?: (module: ModuleId) => void;
  activeStaffName?: string;
}

type PaymentSelection = 'efectivo' | 'digital' | 'fiado';
type DigitalSubMethod = 'transferencia' | 'tarjeta';
type MobileTab = 'mesas' | 'productos' | 'cuenta';

function ProductCardThumb({
  product,
  remainingStock,
  qtyInTable,
}: {
  product: Product;
  remainingStock: number;
  qtyInTable: number;
}) {
  const fallback = getDefaultProductImage(product);
  const url = useMediaUrl(product.mediaId, product.imageUrl || fallback);
  const [broken, setBroken] = useState(false);

  const isOut = remainingStock <= 0;

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-gradient-to-b from-[#1A1D24] to-[#0B0D11] border border-black/10 dark:border-white/10">
      {!broken && url ? (
        <img
          src={url}
          alt={product.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setBroken(true)}
          className={`w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.04] ${
            isOut ? 'opacity-40 grayscale' : ''
          }`}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-[#C89F46]/60 text-xs font-semibold px-2 text-center">
          {product.brand || product.name}
        </div>
      )}
      <span className="glass-sheen absolute inset-0 pointer-events-none" aria-hidden="true" />

      {qtyInTable > 0 && (
        <span
          aria-label={`${qtyInTable} en la mesa`}
          className="absolute top-1.5 left-1.5 min-w-[26px] h-6 px-1.5 rounded-lg bg-[#D8AE4D] text-[#110F0A] text-xs font-mono tabular-nums font-bold flex items-center justify-center shadow-md"
        >
          {qtyInTable}x
        </span>
      )}

      {isOut && (
        <span className="absolute inset-x-0 bottom-0 py-1 bg-red-600/90 text-white text-[10px] font-bold text-center tracking-wide">
          Agotado
        </span>
      )}
    </div>
  );
}

export function PosView({
  state,
  onUpdateState,
  onOpenReceipt,
  onOpenLightbox,
  activeStaffName = 'Propietario',
}: PosViewProps) {
  const { showToast, confirm } = useUiFeedback();

  // Top sub-view: live POS vs sales history
  const [posSubTab, setPosSubTab] = useState<'venta' | 'historial'>('venta');
  const [mobileTab, setMobileTab] = useState<MobileTab>('mesas');

  // Selected active table (MUST be an open table with customer to add items)
  const [selectedTableId, setSelectedTableId] = useState<string>(() => {
    const firstOpen = state.tables.find((t) => isTableOpenForPos(t));
    return firstOpen?.id || '';
  });

  // Live elapsed time ticker (updates every 30s)
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Catalog filters & tools
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('todos');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Reorder mode
  const [reorderMode, setReorderMode] = useState(false);
  const [draftProductOrder, setDraftProductOrder] = useState<Product[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  // Free tables disclosure
  const [showFreeTables, setShowFreeTables] = useState(false);

  // Modals
  const [openTableModal, setOpenTableModal] = useState<{
    mode: 'create' | 'edit';
    table?: RestaurantTable | null;
  } | null>(null);
  const [preAccountOpen, setPreAccountOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);

  // Right-column inline checkout state
  const [paymentMethod, setPaymentMethod] = useState<PaymentSelection>('efectivo');
  const [digitalSubMethod, setDigitalSubMethod] = useState<DigitalSubMethod>('transferencia');
  const [cashReceivedInput, setCashReceivedInput] = useState('');
  const [transferBank, setTransferBank] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [transferProofMediaId, setTransferProofMediaId] = useState('');
  const [transferProofPreview, setTransferProofPreview] = useState('');
  const [fiadoCustomerId, setFiadoCustomerId] = useState('');
  const [isProcessingCheckout, setIsProcessingCheckout] = useState(false);

  const cameraProofInputRef = useRef<HTMLInputElement | null>(null);
  const galleryProofInputRef = useRef<HTMLInputElement | null>(null);

  const activeTables = useMemo(
    () => sortTablesNaturally(state.tables.filter((t) => isTableOpenForPos(t))),
    [state.tables],
  );

  const freeTables = useMemo(
    () => sortTablesNaturally(state.tables.filter((t) => !isTableOpenForPos(t))),
    [state.tables],
  );

  // Resolve currently selected active table; never fall back to a phantom cart
  const activeTable = useMemo<RestaurantTable | null>(() => {
    if (!selectedTableId) return null;
    const found = state.tables.find((t) => t.id === selectedTableId);
    if (!found || !isTableOpenForPos(found)) return null;
    return found;
  }, [selectedTableId, state.tables]);

  // Clear invalid selection automatically if the active table was closed/deleted externally
  useEffect(() => {
    if (selectedTableId && !activeTable) {
      const nextOpen = activeTables[0];
      setSelectedTableId(nextOpen?.id || '');
    }
  }, [selectedTableId, activeTable, activeTables]);

  const bankOptions = useMemo(() => resolveBusinessBankNames(state), [state]);

  // Reset inline checkout fields when switching active table
  useEffect(() => {
    setCashReceivedInput('');
    setTransferRef('');
    setTransferProofMediaId('');
    setTransferProofPreview('');
    setTransferBank((prev) => prev || bankOptions[0] || '');
    if (activeTable) {
      if (activeTable.customerId) {
        setFiadoCustomerId(activeTable.customerId);
      } else if (activeTable.customerName) {
        const match = state.customers.find(
          (c) => c.name.trim().toLowerCase() === activeTable.customerName!.trim().toLowerCase(),
        );
        setFiadoCustomerId(match?.id || '');
      } else {
        setFiadoCustomerId('');
      }
    } else {
      setFiadoCustomerId('');
    }
  }, [activeTable?.id, bankOptions]);

  const comboItemsMap = useMemo(() => {
    const map = new Map<string, Array<{ productId: string; units: number }>>();
    for (const c of state.combos) {
      map.set(c.id, c.items);
    }
    return map;
  }, [state.combos]);

  const activeItems = activeTable?.items || [];
  const activeDiscount = activeTable?.discount || 0;
  const totals = useMemo(
    () => computeSaleTotals(activeItems, activeDiscount),
    [activeItems, activeDiscount],
  );
  const grossSubtotal = round2(totals.subtotal + totals.taxTotal);

  const orderedProducts = useMemo(() => {
    return reorderMode
      ? draftProductOrder
      : sortProductsByOrder(state.products.filter((p) => p.active));
  }, [reorderMode, draftProductOrder, state.products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orderedProducts.filter((p) => {
      if (categoryFilter === 'combos') return false;
      if (categoryFilter !== 'todos' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [orderedProducts, categoryFilter, searchQuery]);

  const filteredCombos = useMemo(() => {
    if (reorderMode) return [];
    if (categoryFilter !== 'todos' && categoryFilter !== 'combos') return [];
    const q = searchQuery.trim().toLowerCase();
    return state.combos
      .filter((c) => c.active)
      .filter((c) => !q || c.name.toLowerCase().includes(q));
  }, [state.combos, categoryFilter, searchQuery, reorderMode]);

  const getProductRemaining = (product: Product) => {
    const reserved = getProductUnitsReservedInTables(product.id, state.tables, comboItemsMap);
    return getRemainingStockUnits(product, reserved);
  };

  const getComboRemaining = (combo: Combo) => {
    if (combo.items.length === 0) return 999;
    let minSets = Infinity;
    for (const part of combo.items) {
      const prod = state.products.find((p) => p.id === part.productId);
      if (!prod || part.units <= 0) continue;
      const rem = getProductRemaining(prod);
      minSets = Math.min(minSets, Math.floor(rem / part.units));
    }
    return minSets === Infinity ? 999 : Math.max(0, minSets);
  };

  const getZoneLabel = (zoneId: string) =>
    state.zones.find((z) => z.id === zoneId)?.name || 'Salón';

  // Ensure an active table is selected before adding anything
  const ensureTableSelected = (): RestaurantTable | null => {
    if (!activeTable) {
      showToast('Selecciona una mesa activa o crea una nueva primero', 'warning');
      setOpenTableModal({ mode: 'create', table: null });
      return null;
    }
    return activeTable;
  };

  const updateActiveTableItems = (updater: (prev: SaleLineItem[]) => SaleLineItem[]) => {
    if (!activeTable) return;
    const targetId = activeTable.id;
    onUpdateState((prev) => ({
      ...prev,
      tables: prev.tables.map((t) => {
        if (t.id !== targetId) return t;
        const nextItems = updater(t.items);
        return {
          ...t,
          items: nextItems,
          status: nextItems.length > 0 || t.customerName?.trim() ? ('ocupada' as const) : ('libre' as const),
          openedAt: t.openedAt || new Date().toISOString(),
        };
      }),
    }));
  };

  const handleAddProduct = (product: Product) => {
    if (reorderMode) return;
    const table = ensureTableSelected();
    if (!table) return;

    const remaining = getProductRemaining(product);
    if (!canAddProductUnits(remaining, 1)) {
      showToast(`Sin stock disponible de ${product.name}`, 'warning');
      return;
    }

    const price = product.priceLocal;
    updateActiveTableItems((prev) => {
      const existing = prev.find(
        (i) => i.kind === 'product' && i.refId === product.id && i.presentationLabel === 'Unidad',
      );
      if (existing) {
        return prev.map((i) =>
          i.id === existing.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [
        ...prev,
        {
          id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'product',
          refId: product.id,
          name: product.name,
          category: product.category,
          presentationLabel: 'Unidad',
          unitsPerItem: 1,
          quantity: 1,
          unitPrice: price,
          unitCost: product.unitCost,
          taxRate: product.taxRate,
          isReturnable: product.isReturnable,
          containerTypeId: product.containerTypeId,
          containerAction: 'none',
          containerQty: 0,
          containerDepositUnit: 0,
        },
      ];
    });
    showToast(`+1 ${product.name}`, 'success', table.name);
  };

  const handleAddCombo = (combo: Combo) => {
    if (reorderMode) return;
    const table = ensureTableSelected();
    if (!table) return;

    const remainingSets = getComboRemaining(combo);
    if (remainingSets <= 0) {
      showToast(`Stock insuficiente para ${combo.name}`, 'warning');
      return;
    }

    const price = combo.priceLocal;
    const unitCost = combo.items.reduce((acc, ci) => {
      const prod = state.products.find((p) => p.id === ci.productId);
      return acc + (prod ? prod.unitCost * ci.units : 0);
    }, 0);

    updateActiveTableItems((prev) => {
      const existing = prev.find((i) => i.kind === 'combo' && i.refId === combo.id);
      if (existing) {
        return prev.map((i) =>
          i.id === existing.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [
        ...prev,
        {
          id: `li_c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'combo',
          refId: combo.id,
          name: combo.name,
          category: 'combo',
          presentationLabel: 'Combo',
          unitsPerItem: 1,
          quantity: 1,
          unitPrice: price,
          unitCost: round2(unitCost),
          taxRate: combo.taxRate,
          isReturnable: false,
          containerTypeId: '',
          containerAction: 'none',
          containerQty: 0,
          containerDepositUnit: 0,
        },
      ];
    });
    showToast(`+1 ${combo.name}`, 'success', table.name);
  };

  const handleUpdateQty = (item: SaleLineItem, delta: number) => {
    if (!activeTable) return;
    if (delta > 0) {
      if (item.kind === 'product') {
        const prod = state.products.find((p) => p.id === item.refId);
        if (prod && !canAddProductUnits(getProductRemaining(prod), item.unitsPerItem)) {
          showToast(`Stock máximo alcanzado para ${item.name}`, 'warning');
          return;
        }
      } else {
        const combo = state.combos.find((c) => c.id === item.refId);
        if (combo && getComboRemaining(combo) <= 0) {
          showToast(`Stock máximo alcanzado para ${item.name}`, 'warning');
          return;
        }
      }
    }
    updateActiveTableItems((prev) =>
      prev
        .map((i) => (i.id === item.id ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0),
    );
  };

  const handleRemoveItem = (lineId: string) => {
    if (!activeTable) return;
    updateActiveTableItems((prev) => prev.filter((i) => i.id !== lineId));
  };

  const handleDiscountChange = (val: number) => {
    if (!activeTable) return;
    const safe = Math.max(0, round2(val));
    const targetId = activeTable.id;
    onUpdateState((prev) => ({
      ...prev,
      tables: prev.tables.map((t) => (t.id === targetId ? { ...t, discount: safe } : t)),
    }));
  };

  // Barcode scan -> requires active table
  const handleBarcodeDetected = (code: string) => {
    const clean = code.trim().toLowerCase();
    const matched = state.products.find(
      (p) =>
        p.active &&
        (p.sku.toLowerCase() === clean ||
          p.sku.toLowerCase().includes(clean) ||
          p.id.toLowerCase() === clean),
    );
    if (!matched) {
      showToast(`No se encontró producto con código "${code}"`, 'warning');
      return;
    }
    playScannerBeep();
    handleAddProduct(matched);
  };

  // Create / Edit table with mandatory customer name
  const handleSaveOpenTable = (payload: {
    customerName: string;
    customerId: string;
    tableName: string;
    zoneId: string;
  }) => {
    const nowIso = new Date().toISOString();
    const targetExisting = openTableModal?.table || null;

    if (openTableModal?.mode === 'edit' && targetExisting) {
      const updated: RestaurantTable = {
        ...targetExisting,
        name: payload.tableName,
        zoneId: payload.zoneId,
        customerName: payload.customerName,
        customerId: payload.customerId,
        status: 'ocupada',
        openedAt: targetExisting.openedAt || nowIso,
      };
      onUpdateState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => (t.id === updated.id ? updated : t)),
      }));
      void saveTableToFirestore(updated);
      setSelectedTableId(updated.id);
      setOpenTableModal(null);
      setMobileTab('productos');
      showToast(`${updated.name} actualizada`, 'success', payload.customerName);
      return;
    }

    // Reuse an explicitly picked free table OR any existing free table matching the chosen label
    const reusableFree =
      (targetExisting && targetExisting.id && !isTableOpenForPos(targetExisting)
        ? targetExisting
        : null) ||
      state.tables.find(
        (t) =>
          !isTableOpenForPos(t) &&
          t.name.trim().toLowerCase() === payload.tableName.trim().toLowerCase(),
      ) ||
      null;

    if (reusableFree) {
      const reopened: RestaurantTable = {
        ...reusableFree,
        name: payload.tableName,
        zoneId: payload.zoneId,
        customerName: payload.customerName,
        customerId: payload.customerId,
        status: 'ocupada',
        openedAt: nowIso,
        items: [],
        discount: 0,
      };
      onUpdateState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => (t.id === reopened.id ? reopened : t)),
      }));
      void saveTableToFirestore(reopened);
      setSelectedTableId(reopened.id);
      setOpenTableModal(null);
      setMobileTab('productos');
      showToast(`Mesa abierta · ${reopened.name}`, 'success', payload.customerName);
      return;
    }

    const created: RestaurantTable = {
      id: `table_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: payload.tableName,
      zoneId: payload.zoneId,
      capacity: 4,
      status: 'ocupada',
      customerId: payload.customerId,
      customerName: payload.customerName,
      serverName: activeStaffName,
      openedAt: nowIso,
      discount: 0,
      items: [],
      notes: '',
    };
    onUpdateState((prev) => ({
      ...prev,
      tables: [...prev.tables, created],
    }));
    void saveTableToFirestore(created);
    setSelectedTableId(created.id);
    setOpenTableModal(null);
    setMobileTab('productos');
    showToast(`Mesa abierta · ${created.name}`, 'success', payload.customerName);
  };

  // Delete / Cancel active table
  const handleDeleteOrCancelTable = async (table: RestaurantTable) => {
    const ok = await confirm({
      title: `Cancelar y eliminar ${table.name}`,
      message:
        table.items.length > 0
          ? `Esta mesa de ${table.customerName || 'cliente'} tiene ${getTableItemCount(table)} producto(s) cargados (${formatUSD(computeSaleTotals(table.items, table.discount || 0).total)}). ¿Deseas cancelarla y eliminarla?`
          : `¿Eliminar ${table.name} (${table.customerName || 'sin consumos'})?`,
      confirmLabel: 'Eliminar mesa',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) => ({
      ...prev,
      tables: prev.tables.filter((t) => t.id !== table.id),
      openTabs: prev.openTabs.filter((ot) => ot.id !== table.id && ot.label !== table.name),
    }));

    if (selectedTableId === table.id) {
      const next = activeTables.find((t) => t.id !== table.id);
      setSelectedTableId(next?.id || '');
    }

    await deleteTableFromFirestore(table.id);
    showToast(`${table.name} eliminada`, 'info');
  };

  // Split bill handler using existing pure function
  const handleConfirmSplit = (
    selectedQuantities: Record<string, number>,
    newCustomerName: string,
    newTableName: string,
  ) => {
    if (!activeTable) return;
    let createdSplit: RestaurantTable | null = null;
    onUpdateState((prev) => {
      const res = splitTableBillInState(prev, activeTable.id, selectedQuantities, newTableName);
      if (res.splitTable) {
        const withCustomer: RestaurantTable = {
          ...res.splitTable,
          customerName: newCustomerName,
          customerId: '',
          status: 'ocupada',
        };
        createdSplit = withCustomer;
        return {
          ...res.nextState,
          tables: res.nextState.tables.map((t) => (t.id === withCustomer.id ? withCustomer : t)),
        };
      }
      return res.nextState;
    });
    setSplitModalOpen(false);
    if (createdSplit) {
      const splitRef = createdSplit as RestaurantTable;
      void saveTableToFirestore(splitRef);
      setSelectedTableId(splitRef.id);
      showToast(`Cuenta dividida en ${splitRef.name}`, 'success', newCustomerName);
    }
  };

  // Transfer proof upload
  const handleProofFileSelected = async (file: File | undefined) => {
    if (!file) return;
    try {
      const preview = await compressImageFileToDataUrl(file, 900, 0.72);
      setTransferProofPreview(preview);
      const asset = await saveMediaAsset({ file, kind: 'transfer' });
      setTransferProofMediaId(asset.id);
      showToast('Comprobante adjuntado');
    } catch {
      showToast('No se pudo procesar la imagen', 'warning');
    }
  };

  // Inline checkout: COBRAR MESA
  const tenderedNum = round2(Number(cashReceivedInput) || 0);
  const effectiveCashGiven =
    cashReceivedInput.trim() === '' ? totals.total : tenderedNum;
  const changePreview = round2(Math.max(0, effectiveCashGiven - totals.total));

  const handleCheckoutTable = async () => {
    if (isProcessingCheckout || !activeTable) return;
    if (activeItems.length === 0) {
      showToast('Agrega al menos un producto a la mesa para cobrar', 'warning');
      return;
    }

    setIsProcessingCheckout(true);
    try {
      const total = totals.total;
      let cashPaid = 0;
      let transferPaid = 0;
      let cardPaid = 0;
      let fiadoAmount = 0;
      let changeGiven = 0;
      let customerId = activeTable.customerId || '';
      let customerName = (activeTable.customerName || '').trim() || 'Consumidor Final';

      if (paymentMethod === 'efectivo') {
        if (cashReceivedInput.trim() !== '' && tenderedNum < total) {
          showToast(
            `El monto recibido (${formatUSD(tenderedNum)}) es menor al total (${formatUSD(total)})`,
            'warning',
          );
          setIsProcessingCheckout(false);
          return;
        }
        cashPaid = total;
        changeGiven = cashReceivedInput.trim() === '' ? 0 : round2(tenderedNum - total);
      } else if (paymentMethod === 'digital') {
        if (digitalSubMethod === 'transferencia') transferPaid = total;
        else cardPaid = total;
      } else if (paymentMethod === 'fiado') {
        fiadoAmount = total;
        if (fiadoCustomerId) {
          const existingCust = state.customers.find((c) => c.id === fiadoCustomerId);
          if (existingCust) {
            customerId = existingCust.id;
            customerName = existingCust.name;
          }
        } else {
          // Match by table customer name or create customer record automatically
          const matchedCust = state.customers.find(
            (c) => c.name.trim().toLowerCase() === customerName.toLowerCase(),
          );
          if (matchedCust) {
            customerId = matchedCust.id;
            customerName = matchedCust.name;
          } else {
            const newCust: Customer = {
              id: `cust_${Date.now()}`,
              name: customerName,
              idType: 'consumidor_final',
              idNumber: '',
              phone: '',
              email: '',
              address: '',
              creditLimit: 200,
              balance: 0,
            };
            customerId = newCust.id;
            onUpdateState((prev) => ({
              ...prev,
              customers: [newCust, ...prev.customers],
            }));
          }
        }
      }

      const nowIso = new Date().toISOString();
      const saleId = `sale_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const tableIdToClose = activeTable.id;
      const tableLabelToRecord = activeTable.name;
      const itemsToSell = activeItems.map((i) => ({ ...i }));
      const discountToApply = activeDiscount;

      let createdSale: Sale | null = null;
      onUpdateState((prev) => {
        const { nextState, sale } = applySaleToState(prev, {
          saleId,
          createdAt: nowIso,
          mode: 'local',
          tableId: tableIdToClose,
          serverName: activeStaffName,
          tabLabel: tableLabelToRecord,
          customerId,
          customerName,
          customerIdType: 'consumidor_final',
          customerIdNumber: '9999999999999',
          customerEmail: '',
          customerPhone: '',
          customerAddress: '',
          items: itemsToSell,
          discount: discountToApply,
          cashPaid,
          transferPaid,
          cardPaid,
          fiadoAmount,
          changeGiven,
          bankName: transferPaid > 0 ? transferBank : undefined,
          transferRef: transferPaid > 0 ? transferRef.trim() : undefined,
          transferMediaId: transferPaid > 0 ? transferProofMediaId : undefined,
          transferStatus: transferPaid > 0 ? 'pendiente' : undefined,
          generateElectronicInvoice: false,
        });
        createdSale = sale;
        return nextState;
      });

      // Persist cleared/freed table to Firestore
      void saveTableToFirestore({
        ...activeTable,
        status: 'libre',
        items: [],
        customerId: '',
        customerName: '',
        openedAt: undefined,
        discount: 0,
        notes: '',
      });

      setCashReceivedInput('');
      setTransferRef('');
      setTransferProofMediaId('');
      setTransferProofPreview('');
      setPaymentMethod('efectivo');

      const nextOpen = activeTables.find((t) => t.id !== tableIdToClose);
      setSelectedTableId(nextOpen?.id || '');
      setMobileTab('mesas');

      showToast(
        changeGiven > 0
          ? `${tableLabelToRecord} cobrada · Cambio ${formatUSD(changeGiven)}`
          : `${tableLabelToRecord} cobrada · ${formatUSD(total)}`,
        'success',
        customerName,
      );

      if (createdSale) {
        onOpenReceipt(createdSale, 'ticket');
      }
    } finally {
      setIsProcessingCheckout(false);
    }
  };

  // Reorder Mode helpers
  const startReorderMode = () => {
    setDraftProductOrder(sortProductsByOrder(state.products.filter((p) => p.active)));
    setCategoryFilter('todos');
    setSearchQuery('');
    setReorderMode(true);
  };

  const moveDraftProduct = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= draftProductOrder.length || fromIdx === toIdx) return;
    setDraftProductOrder((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
  };

  const handleSaveOrder = async () => {
    setSavingOrder(true);
    try {
      const updated = draftProductOrder.map((p, idx) => ({ ...p, order: idx }));
      const orderMap = new Map(updated.map((p) => [p.id, p.order ?? 0]));
      onUpdateState((prev) => ({
        ...prev,
        products: sortProductsByOrder(
          prev.products.map((p) => (orderMap.has(p.id) ? { ...p, order: orderMap.get(p.id) } : p)),
        ),
      }));
      await saveProductsOrderBatch(updated).catch(() => undefined);
      setReorderMode(false);
      showToast('Orden de productos guardado');
    } finally {
      setSavingOrder(false);
    }
  };

  const suggestedNewTableName = useMemo(() => {
    const usedNums = new Set<number>();
    for (const t of state.tables) {
      const match = t.name.match(/mesa\s+(\d+)/i);
      if (match) usedNums.add(Number(match[1]));
    }
    let n = 1;
    while (usedNums.has(n)) n += 1;
    return `Mesa ${n}`;
  }, [state.tables]);

  const quickStartLocations = useMemo(
    () => [
      { label: 'Mesa 1', zoneId: state.zones[0]?.id || 'zone_salon' },
      { label: 'Mesa 2', zoneId: state.zones[0]?.id || 'zone_salon' },
      { label: 'Mesa 3', zoneId: state.zones[0]?.id || 'zone_salon' },
      { label: 'Mesa 4', zoneId: state.zones[0]?.id || 'zone_salon' },
      {
        label: 'Barra',
        zoneId:
          state.zones.find((z) => z.name.toLowerCase().includes('barra'))?.id ||
          state.zones[0]?.id ||
          'zone_salon',
      },
      {
        label: 'Terraza',
        zoneId:
          state.zones.find((z) => z.name.toLowerCase().includes('terraza'))?.id ||
          state.zones[0]?.id ||
          'zone_salon',
      },
    ],
    [state.zones],
  );

  const openQuickPresetTable = (label: string, zoneId: string) => {
    const existingFree = state.tables.find(
      (t) =>
        !isTableOpenForPos(t) &&
        t.name.trim().toLowerCase() === label.trim().toLowerCase(),
    );
    if (existingFree) {
      setOpenTableModal({ mode: 'create', table: existingFree });
    } else {
      setOpenTableModal({
        mode: 'create',
        table: {
          id: '',
          name: label,
          zoneId,
          capacity: 4,
          status: 'libre',
          items: [],
          customerId: '',
          notes: '',
        },
      });
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-2">
      {/* Phone Segmented Navigation (< 768px only; iPad portrait sees Catalog + Account side by side) */}
      <div className="md:hidden grid grid-cols-3 gap-1.5 p-1 surface-inset rounded-2xl shrink-0">
        {[
          { id: 'mesas' as const, label: `Mesas (${activeTables.length})` },
          { id: 'productos' as const, label: 'Productos' },
          {
            id: 'cuenta' as const,
            label: activeTable ? `Cuenta (${getTableItemCount(activeTable)})` : 'Cuenta',
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setPosSubTab('venta');
              setMobileTab(tab.id);
            }}
            className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
              posSubTab === 'venta' && mobileTab === tab.id
                ? 'btn-primary'
                : 'text-[#5A5246] dark:text-[#CFC6B4]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* iPad Portrait Horizontal Active Tables Strip (768px–1023px) */}
      {posSubTab === 'venta' && (
        <div
          aria-label="Mesas activas tablet"
          className="hidden md:flex lg:hidden items-center gap-2 shrink-0 overflow-x-auto pb-0.5"
        >
          <button
            type="button"
            onClick={() => setOpenTableModal({ mode: 'create', table: null })}
            className="btn-primary min-h-[48px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nueva Mesa</span>
          </button>

          {activeTables.length === 0 ? (
            <div className="flex items-center gap-1.5">
              {quickStartLocations.slice(0, 4).map((loc) => (
                <button
                  key={loc.label}
                  type="button"
                  onClick={() => openQuickPresetTable(loc.label, loc.zoneId)}
                  className="btn-tactile min-h-[48px] px-3.5 rounded-xl border border-dashed border-[#C89F46]/45 bg-[#C89F46]/8 text-xs font-semibold text-[#8A5E14] dark:text-[#F1D99A] whitespace-nowrap shrink-0"
                >
                  + {loc.label}
                </button>
              ))}
            </div>
          ) : (
            activeTables.map((table) => {
              const isSelected = activeTable?.id === table.id;
              const tTotal = computeSaleTotals(table.items, table.discount || 0).total;
              const count = getTableItemCount(table);
              return (
                <button
                  key={table.id}
                  type="button"
                  onClick={() => setSelectedTableId(table.id)}
                  className={`min-h-[48px] px-3.5 py-1.5 rounded-xl border text-left shrink-0 flex items-center gap-3 transition-all ${
                    isSelected
                      ? 'bg-[#C89F46]/20 border-[#C89F46] shadow-[0_0_0_1px_rgba(200,159,70,0.45)]'
                      : 'surface-card border-black/10 dark:border-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#181512] dark:text-[#F6F2E8] leading-tight truncate max-w-[130px]">
                      {table.customerName?.trim() || 'Sin nombre'}
                    </p>
                    <p className="text-[10px] text-[#6D6557] dark:text-[#ACA391] leading-tight whitespace-nowrap">
                      {table.name} · {count} {count === 1 ? 'prod.' : 'prods.'}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-bold text-[#8A5E14] dark:text-[#F1D99A] shrink-0">
                    {formatUSD(tTotal)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {posSubTab === 'historial' ? (
        /* Sales History View */
        <div className="flex-1 min-h-0 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-sm font-bold font-display">
              Historial de ventas ({state.sales.length})
            </h2>
            <button
              type="button"
              onClick={() => setPosSubTab('venta')}
              className="btn-primary px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Volver a Mesas</span>
            </button>
          </div>
          <div className="flex-1 min-h-0 surface-card rounded-2xl overflow-hidden flex flex-col">
            <div className="flex-1 overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 z-10 border-b border-black/10 dark:border-white/10 bg-[#FAF7F2] dark:bg-[#13151B] text-[#6D6557] dark:text-[#ACA391]">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Comprobante</th>
                    <th className="text-left px-4 py-3 font-semibold">Mesa / Cliente</th>
                    <th className="text-left px-4 py-3 font-semibold">Pago</th>
                    <th className="text-right px-4 py-3 font-semibold">Total</th>
                    <th className="text-right px-4 py-3 font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6 dark:divide-white/6">
                  {state.sales.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-12 text-center text-[#6D6557] dark:text-[#ACA391]"
                      >
                        Aún no hay ventas registradas.
                      </td>
                    </tr>
                  ) : (
                    state.sales.slice(0, 80).map((sale) => (
                      <tr
                        key={sale.id}
                        className={sale.status === 'anulada' ? 'opacity-50 line-through' : ''}
                      >
                        <td className="px-4 py-2.5 font-mono">
                          <p className="font-semibold">{sale.invoiceSequential}</p>
                          <p className="text-[10px] text-[#6D6557] dark:text-[#9E9583]">
                            {formatDateTime(sale.createdAt)}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-semibold">{sale.tabLabel}</p>
                          <p className="text-[11px] text-[#6D6557] dark:text-[#ACA391]">
                            {sale.customerName}
                          </p>
                        </td>
                        <td className="px-4 py-2.5 text-[#5A5246] dark:text-[#CFC6B4]">
                          {[
                            sale.cashPaid > 0 ? `Efectivo ${formatUSD(sale.cashPaid)}` : '',
                            sale.transferPaid > 0 ? `Transf. ${formatUSD(sale.transferPaid)}` : '',
                            sale.cardPaid > 0 ? `Tarjeta ${formatUSD(sale.cardPaid)}` : '',
                            sale.fiadoAmount > 0 ? `Fiado ${formatUSD(sale.fiadoAmount)}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-[#8A5E14] dark:text-[#F1D99A]">
                          {formatUSD(sale.total)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(sale, 'ticket')}
                              className="btn-tactile p-1.5 rounded-lg border border-black/10 dark:border-white/12"
                              title="Ver ticket"
                              aria-label={`Ver ticket ${sale.invoiceSequential}`}
                            >
                              <Receipt className="w-3.5 h-3.5" />
                            </button>
                            {sale.transferMediaId && onOpenLightbox && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenLightbox({
                                    mediaId: sale.transferMediaId!,
                                    title: `Transferencia ${sale.invoiceSequential}`,
                                    subtitle: `${sale.customerName} · ${formatUSD(sale.transferPaid)}`,
                                  })
                                }
                                className="btn-tactile p-1.5 rounded-lg border border-black/10 dark:border-white/12 text-[#8A5E14] dark:text-[#F1D99A]"
                                title="Ver comprobante"
                                aria-label={`Ver comprobante ${sale.invoiceSequential}`}
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {sale.status !== 'anulada' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: `Anular ${sale.invoiceSequential}`,
                                    message:
                                      'Se devolverá el stock al inventario y se reversará el movimiento en caja.',
                                    confirmLabel: 'Anular venta',
                                    danger: true,
                                  });
                                  if (!ok) return;
                                  onUpdateState((prev) =>
                                    voidSaleInState(prev, sale.id, 'Anulada desde POS'),
                                  );
                                  showToast('Venta anulada', 'info');
                                }}
                                className="btn-tactile p-1.5 rounded-lg border border-black/10 dark:border-white/12 text-amber-600"
                                title="Anular"
                                aria-label={`Anular ${sale.invoiceSequential}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: `Eliminar ${sale.invoiceSequential}`,
                                  message: '¿Eliminar este registro del historial?',
                                  confirmLabel: 'Eliminar',
                                  danger: true,
                                });
                                if (!ok) return;
                                onUpdateState((prev) => deleteSaleFromState(prev, sale.id, true));
                                showToast('Venta eliminada', 'info');
                              }}
                              className="btn-tactile p-1.5 rounded-lg border border-black/10 dark:border-white/12 text-red-600"
                              title="Eliminar"
                              aria-label={`Eliminar ${sale.invoiceSequential}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* 3-COLUMN ERGONOMIC POS LAYOUT — Independent scroll per column, zero global scroll */
        <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
          {/* ==========================================================
              COLUMNA IZQUIERDA (22%–25%): PANEL DE MESAS ACTIVAS
             ========================================================== */}
          <aside
            aria-label="Mesas Activas"
            className={`surface-card rounded-2xl p-3 flex flex-col gap-3 min-h-0 overflow-hidden ${
              mobileTab === 'mesas' ? 'flex w-full' : 'hidden'
            } md:hidden lg:flex lg:w-[205px] xl:w-[24%] xl:min-w-[235px] xl:max-w-[320px] lg:shrink-0`}
          >
            {/* Header with live count + big + Nueva Mesa CTA */}
            <div className="space-y-2.5 shrink-0 pb-2.5 border-b border-black/8 dark:border-white/8">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-bold font-display text-[#181512] dark:text-[#F6F2E8]">
                  Mesas activas
                </h2>
                <span className="text-xs font-mono tabular-nums font-semibold text-[#8A5E14] dark:text-[#F1D99A]">
                  {activeTables.length} {activeTables.length === 1 ? 'abierta' : 'abiertas'}
                </span>
              </div>
              <button
                type="button"
                data-testid="new-table-button"
                onClick={() => setOpenTableModal({ mode: 'create', table: null })}
                className="btn-primary w-full min-h-[50px] py-3 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Nueva Mesa</span>
              </button>
            </div>

            {/* Scrollable Active Tables List */}
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5 pb-4 lg:pb-0">
              {activeTables.length === 0 ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-dashed border-black/15 dark:border-white/15 p-5 text-center space-y-2">
                    <Users className="w-6 h-6 mx-auto text-[#C89F46]/70" />
                    <p className="text-xs font-semibold text-[#2D2820] dark:text-[#EAE4D6]">
                      No hay mesas abiertas
                    </p>
                    <p className="text-[11px] text-[#6D6557] dark:text-[#ACA391] leading-snug">
                      Toca &ldquo;+ Nueva Mesa&rdquo; o elige una ubicación rápida abajo.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {quickStartLocations.map((loc) => (
                      <button
                        key={loc.label}
                        type="button"
                        onClick={() => openQuickPresetTable(loc.label, loc.zoneId)}
                        className="btn-tactile min-h-[48px] px-3 py-2.5 rounded-xl border border-[#C89F46]/35 bg-[#C89F46]/10 text-xs font-bold text-[#8A5E14] dark:text-[#F1D99A] flex items-center justify-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>{loc.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                activeTables.map((table) => {
                  const isSelected = activeTable?.id === table.id;
                  const itemCount = getTableItemCount(table);
                  const tTotal = computeSaleTotals(table.items, table.discount || 0).total;
                  const elapsed = formatElapsedTime(table.openedAt, nowMs);
                  const zoneName = getZoneLabel(table.zoneId);

                  return (
                    <button
                      key={table.id}
                      type="button"
                      onClick={() => {
                        setSelectedTableId(table.id);
                        setMobileTab('productos');
                      }}
                      className={`w-full text-left rounded-xl p-3 border transition-all ${
                        isSelected
                          ? 'bg-[#C89F46]/18 dark:bg-[#C89F46]/16 border-[#C89F46] shadow-[0_0_0_1px_rgba(200,159,70,0.45)]'
                          : 'bg-black/[0.025] dark:bg-[#111318] border-black/8 dark:border-white/8 hover:border-[#C89F46]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-[#181512] dark:text-[#F6F2E8] truncate leading-tight">
                          {table.customerName?.trim() || 'Sin nombre'}
                        </p>
                        <span className="text-sm font-bold font-mono tabular-nums text-[#8A5E14] dark:text-[#F1D99A] shrink-0">
                          {formatUSD(tTotal)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#6D6557] dark:text-[#ACA391] truncate">
                        <span className="font-semibold text-[#2D2820] dark:text-[#EAE4D6]">
                          {table.name}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{zoneName}</span>
                      </div>
                      <div className="mt-2 pt-2 border-t border-black/6 dark:border-white/6 flex items-center justify-between text-[11px] text-[#6D6557] dark:text-[#ACA391]">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3 shrink-0" />
                          {elapsed}
                        </span>
                        <span className="font-mono tabular-nums">
                          {itemCount} {itemCount === 1 ? 'prod.' : 'prods.'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}

              {/* Saved free/empty tables (optional quick assign with mandatory client name) */}
              {freeTables.length > 0 && (
                <div className="pt-2 border-t border-black/8 dark:border-white/8">
                  <button
                    type="button"
                    aria-expanded={showFreeTables}
                    onClick={() => setShowFreeTables((v) => !v)}
                    className="w-full py-1.5 px-1 flex items-center justify-between text-[11px] font-semibold text-[#6D6557] dark:text-[#ACA391] hover:text-[#181512] dark:hover:text-[#F6F2E8]"
                  >
                    <span>Mesas libres ({freeTables.length})</span>
                    <span>{showFreeTables ? 'Ocultar' : 'Mostrar'}</span>
                  </button>
                  {showFreeTables && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1.5">
                      {freeTables.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setOpenTableModal({ mode: 'create', table: t })}
                          className="btn-tactile px-2.5 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] text-left hover:border-[#C89F46]/50"
                        >
                          <p className="text-xs font-semibold truncate">{t.name}</p>
                          <p className="text-[10px] text-[#6D6557] dark:text-[#9E9583] truncate">
                            {getZoneLabel(t.zoneId)}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>

          {/* ==========================================================
              COLUMNA CENTRAL (45%–50%): CATÁLOGO TÁCTIL DE PRODUCTOS
             ========================================================== */}
          <section
            aria-label="Catálogo de productos"
            className={`flex-1 min-w-0 min-h-0 flex flex-col gap-2 overflow-hidden ${
              mobileTab === 'productos' ? 'flex' : 'hidden'
            } md:flex`}
          >
            {/* Phone Quick Active Table Switcher (switch tables without leaving Productos) */}
            <div className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setOpenTableModal({ mode: 'create', table: null })}
                className="btn-primary min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Mesa</span>
              </button>
              {activeTables.map((table) => {
                const isSelected = activeTable?.id === table.id;
                const tTotal = computeSaleTotals(table.items, table.discount || 0).total;
                return (
                  <button
                    key={table.id}
                    type="button"
                    onClick={() => setSelectedTableId(table.id)}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-[#C89F46]/22 border-[#C89F46] text-[#8A5E14] dark:text-[#F1D99A]'
                        : 'surface-card border-black/10 dark:border-white/10 text-[#5A5246] dark:text-[#CFC6B4]'
                    }`}
                  >
                    <span className="truncate max-w-[96px]">
                      {table.customerName?.trim() || table.name}
                    </span>
                    <span className="font-mono tabular-nums font-bold">{formatUSD(tTotal)}</span>
                  </button>
                );
              })}
            </div>

            {/* Fixed Top Search + Controls + Category Pills */}
            <div className="surface-card rounded-2xl p-2 sm:p-2.5 space-y-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <div className="relative flex-1 min-w-[140px]">
                  <Search className="w-4 h-4 text-[#6D6557] dark:text-[#ACA391] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar producto"
                    aria-label="Buscar productos"
                    className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#0B0D11] text-base md:text-xs text-[#181512] dark:text-[#F6F2E8] focus:outline-none focus:border-[#C89F46]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6D6557] hover:text-[#181512] dark:hover:text-[#F6F2E8]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  aria-label="Escanear código"
                  className="btn-tactile min-h-[42px] px-3 py-2 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#171A21] text-xs font-semibold text-[#181512] dark:text-[#F1D99A] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ScanBarcode className="w-4 h-4" />
                  <span className="hidden xl:inline">Escanear</span>
                </button>

                {!reorderMode ? (
                  <>
                    <button
                      type="button"
                      onClick={startReorderMode}
                      aria-label="Ordenar productos"
                      className="btn-tactile min-h-[42px] px-3 py-2 rounded-xl border border-black/12 dark:border-white/12 text-xs font-semibold text-[#5A5246] dark:text-[#D9D1C1] inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <GripVertical className="w-4 h-4" />
                      <span className="hidden xl:inline">Ordenar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPosSubTab('historial')}
                      aria-label={`Historial (${state.sales.length})`}
                      className="btn-tactile min-h-[42px] px-3 py-2 rounded-xl border border-black/12 dark:border-white/12 text-xs font-semibold text-[#5A5246] dark:text-[#D9D1C1] inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <History className="w-4 h-4" />
                      <span className="hidden xl:inline">Historial ({state.sales.length})</span>
                      <span className="xl:hidden font-mono tabular-nums">{state.sales.length}</span>
                    </button>
                  </>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleSaveOrder()}
                      disabled={savingOrder}
                      className="btn-primary min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Check className="w-4 h-4" />
                      <span>{savingOrder ? 'Guardando...' : 'Guardar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReorderMode(false)}
                      className="btn-tactile min-h-[42px] px-3 py-2 rounded-xl border border-black/12 dark:border-white/12 text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>

              {!reorderMode && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {[
                    { id: 'todos', name: 'Todos' },
                    ...state.categories.map((c) => ({
                      id: c.id,
                      name: c.id === 'bebida' ? 'Bebidas' : c.name,
                    })),
                    { id: 'combos', name: 'Combos' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`btn-tactile min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border ${
                        categoryFilter === cat.id
                          ? 'btn-primary'
                          : 'bg-black/[0.025] dark:bg-[#111318] border-black/10 dark:border-white/10 text-[#5A5246] dark:text-[#CFC6B4] hover:border-[#C89F46]/45'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Guard Banner when no table is selected */}
            {!activeTable && (
              <div
                role="alert"
                className="rounded-xl px-3 py-2 bg-amber-500/12 border border-amber-500/40 flex items-center justify-between gap-2 shrink-0"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-[#F6DCA0] min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    Abre una mesa para agregar productos.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenTableModal({ mode: 'create', table: null })}
                  className="btn-primary min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                >
                  + Nueva Mesa
                </button>
              </div>
            )}

            {/* Independent Scrolling Product Grid */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 pb-20 md:pb-2">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5">
                {filteredProducts.map((product, idx) => {
                  const remaining = getProductRemaining(product);
                  const isOut = remaining <= 0;
                  const qtyInTable = getProductQtyInTable(activeTable, product.id, 'product');

                  return (
                    <button
                      key={product.id}
                      type="button"
                      draggable={reorderMode}
                      onDragStart={() => {
                        if (reorderMode) setDraggingId(product.id);
                      }}
                      onDragOver={(e) => {
                        if (reorderMode) e.preventDefault();
                      }}
                      onDrop={() => {
                        if (!reorderMode || !draggingId || draggingId === product.id) return;
                        const from = draftProductOrder.findIndex((x) => x.id === draggingId);
                        const to = draftProductOrder.findIndex((x) => x.id === product.id);
                        if (from >= 0 && to >= 0) moveDraftProduct(from, to);
                        setDraggingId(null);
                      }}
                      onClick={() => handleAddProduct(product)}
                      className={`group surface-card surface-card-hover rounded-2xl p-2 flex flex-col gap-2 text-left select-none transition-transform ${
                        qtyInTable > 0 ? 'border-[#C89F46]/65' : ''
                      } ${
                        !activeTable && !reorderMode
                          ? 'opacity-75'
                          : isOut && !reorderMode
                            ? 'opacity-65'
                            : 'active:scale-[0.97]'
                      } ${reorderMode ? 'cursor-grab active:cursor-grabbing' : ''}`}
                    >
                      <ProductCardThumb
                        product={product}
                        remainingStock={remaining}
                        qtyInTable={qtyInTable}
                      />

                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5 px-0.5">
                        <p className="text-xs font-bold leading-snug line-clamp-2 text-[#181512] dark:text-[#F6F2E8]">
                          {product.name}
                        </p>
                        <div className="flex items-baseline justify-between gap-1.5">
                          <span className="text-base font-bold font-mono tabular-nums text-[#8A5E14] dark:text-[#F1D99A]">
                            {formatUSD(product.priceLocal)}
                          </span>
                          <span
                            className={`text-[11px] font-mono tabular-nums font-semibold whitespace-nowrap ${
                              isOut
                                ? 'text-red-600 dark:text-red-400'
                                : remaining <= product.minStockUnits
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-[#6D6557] dark:text-[#A8A090]'
                            }`}
                          >
                            {isOut ? 'Agotado' : `${remaining} u.`}
                          </span>
                        </div>
                      </div>

                      {reorderMode && (
                        <div
                          className="grid grid-cols-3 gap-1 pt-1 border-t border-black/8 dark:border-white/8"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => moveDraftProduct(idx, idx - 1)}
                            disabled={idx === 0}
                            aria-label="Mover izquierda"
                            className="p-1.5 rounded-lg bg-black/5 dark:bg-white/10 flex items-center justify-center disabled:opacity-30"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveDraftProduct(idx, 0)}
                            disabled={idx === 0}
                            aria-label="Enviar al inicio"
                            className="p-1.5 rounded-lg bg-[#C89F46]/20 text-[#8A5E14] dark:text-[#F1D99A] flex items-center justify-center disabled:opacity-30"
                          >
                            <Star className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveDraftProduct(idx, idx + 1)}
                            disabled={idx === draftProductOrder.length - 1}
                            aria-label="Mover derecha"
                            className="p-1.5 rounded-lg bg-black/5 dark:bg-white/10 flex items-center justify-center disabled:opacity-30"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </button>
                  );
                })}

                {filteredCombos.map((combo) => {
                  const qtyInTable = getProductQtyInTable(activeTable, combo.id, 'combo');
                  const remainingSets = getComboRemaining(combo);
                  const isOut = remainingSets <= 0;
                  return (
                    <button
                      key={combo.id}
                      type="button"
                      onClick={() => handleAddCombo(combo)}
                      className={`group surface-card surface-card-hover rounded-2xl p-2 flex flex-col gap-2 text-left relative active:scale-[0.97] ${
                        qtyInTable > 0 ? 'border-[#C89F46]/70' : 'border-[#C89F46]/30'
                      } ${!activeTable || isOut ? 'opacity-70' : ''}`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-gradient-to-br from-[#C89F46]/25 via-[#241E14] to-[#0E1015] border border-[#C89F46]/30 flex flex-col items-center justify-center gap-1.5">
                        <Layers className="w-7 h-7 text-[#F1D99A]" />
                        <span className="text-[11px] font-bold tracking-wider uppercase text-[#F1D99A]">
                          Combo
                        </span>
                        {qtyInTable > 0 && (
                          <span
                            aria-label={`${qtyInTable} en la mesa`}
                            className="absolute top-1.5 left-1.5 min-w-[26px] h-6 px-1.5 rounded-lg bg-[#D8AE4D] text-[#110F0A] text-xs font-mono tabular-nums font-bold flex items-center justify-center shadow-md"
                          >
                            {qtyInTable}x
                          </span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5 px-0.5">
                        <p className="text-xs font-bold leading-snug line-clamp-2 text-[#181512] dark:text-[#F6F2E8]">
                          {combo.name}
                        </p>
                        <div className="flex items-baseline justify-between gap-1.5">
                          <span className="text-base font-bold font-mono tabular-nums text-[#8A5E14] dark:text-[#F1D99A]">
                            {formatUSD(combo.priceLocal)}
                          </span>
                          <span
                            className={`text-[11px] font-mono tabular-nums font-semibold whitespace-nowrap ${
                              isOut
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-[#6D6557] dark:text-[#A8A090]'
                            }`}
                          >
                            {isOut ? 'Agotado' : `${remainingSets} disp.`}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {filteredProducts.length === 0 && filteredCombos.length === 0 && (
                <div className="surface-card rounded-2xl p-10 text-center text-xs text-[#6D6557] dark:text-[#ACA391]">
                  No hay productos que coincidan con tu búsqueda.
                </div>
              )}
            </div>
          </section>

          {/* ==========================================================
              COLUMNA DERECHA (28%–30%): CUENTA ACTUAL Y COBRO
             ========================================================== */}
          <aside
            aria-label="Cuenta Actual y Cobro"
            className={`surface-card rounded-2xl flex flex-col min-h-0 overflow-hidden ${
              mobileTab === 'cuenta' ? 'flex w-full' : 'hidden'
            } md:flex md:w-[305px] lg:w-[290px] xl:w-[29%] xl:min-w-[305px] xl:max-w-[390px] md:shrink-0`}
          >
            {!activeTable ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
                <span className="w-12 h-12 rounded-2xl bg-[#C89F46]/15 border border-[#C89F46]/35 flex items-center justify-center text-[#8A5E14] dark:text-[#F1D99A]">
                  <ShoppingCart className="w-6 h-6" />
                </span>
                <div className="space-y-1">
                  <h3 className="text-base font-bold font-display">Sin mesa seleccionada</h3>
                  <p className="text-xs text-[#6D6557] dark:text-[#ACA391] leading-relaxed">
                    Elige una mesa abierta de la lista izquierda o crea una nueva con el nombre del cliente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenTableModal({ mode: 'create', table: null })}
                  className="btn-primary px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva Mesa</span>
                </button>
              </div>
            ) : (
              <>
                {/* Table Header + Quick Actions */}
                <div className="p-3.5 border-b border-black/10 dark:border-white/10 space-y-2.5 shrink-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold font-display text-[#181512] dark:text-[#F6F2E8] truncate leading-tight">
                        {activeTable.customerName?.trim() || 'Sin nombre'}
                      </h3>
                      <p className="text-xs text-[#6D6557] dark:text-[#ACA391] mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[#8A5E14] dark:text-[#F1D99A]">
                          {activeTable.name}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getZoneLabel(activeTable.zoneId)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatOpenedClock(activeTable.openedAt)} ({formatElapsedTime(activeTable.openedAt, nowMs)})
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpenTableModal({ mode: 'edit', table: activeTable })}
                      aria-label="Editar nombre y mesa"
                      title="Editar nombre y mesa"
                      className="btn-tactile p-2 rounded-xl border border-black/10 dark:border-white/12 text-[#5A5246] dark:text-[#D9D1C1] hover:border-[#C89F46]/60 shrink-0"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quick Actions: Pre-cuenta | Dividir | Eliminar */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreAccountOpen(true)}
                      disabled={activeItems.length === 0}
                      className="btn-tactile py-1.5 px-2 rounded-lg border border-black/10 dark:border-white/12 bg-black/[0.025] dark:bg-white/[0.04] text-[11px] font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40 whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                      <span>Pre-cuenta</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitModalOpen(true)}
                      disabled={getTableItemCount(activeTable) < 2}
                      className="btn-tactile py-1.5 px-2 rounded-lg border border-black/10 dark:border-white/12 bg-black/[0.025] dark:bg-white/[0.04] text-[11px] font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40 whitespace-nowrap"
                    >
                      <Scissors className="w-3.5 h-3.5 shrink-0" />
                      <span>Dividir</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteOrCancelTable(activeTable)}
                      aria-label={`Eliminar ${activeTable.name}`}
                      className="btn-tactile py-1.5 px-2 rounded-lg border border-red-500/30 bg-red-500/8 text-[11px] font-semibold text-red-600 dark:text-red-400 inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Cancelar</span>
                    </button>
                  </div>
                </div>

                {/* Independent Scroll: Consumption List */}
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
                  {activeItems.length === 0 ? (
                    <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center text-xs text-[#6D6557] dark:text-[#ACA391] gap-1.5">
                      <ShoppingCart className="w-6 h-6 text-[#C89F46]/60" />
                      <p className="font-semibold text-[#2D2820] dark:text-[#EAE4D6]">
                        Cuenta vacía
                      </p>
                      <p className="text-[11px]">
                        Toca cualquier producto del catálogo para agregarlo.
                      </p>
                    </div>
                  ) : (
                    activeItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-black/[0.025] dark:bg-[#0E1015] border border-black/8 dark:border-white/8 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold leading-snug text-[#181512] dark:text-[#F6F2E8]">
                            {item.name}
                          </p>
                          <span className="text-xs font-mono tabular-nums font-bold text-[#8A5E14] dark:text-[#F1D99A] shrink-0">
                            {formatUSD(item.unitPrice * item.quantity)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono tabular-nums text-[#6D6557] dark:text-[#ACA391]">
                            {formatUSD(item.unitPrice)} c/u
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(item, -1)}
                              aria-label={`Restar 1 ${item.name}`}
                              className="btn-tactile w-11 h-11 lg:w-9 lg:h-9 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#1A1D24] flex items-center justify-center"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-7 text-center text-sm font-mono tabular-nums font-bold">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(item, 1)}
                              aria-label={`Sumar 1 ${item.name}`}
                              className="btn-tactile w-11 h-11 lg:w-9 lg:h-9 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#1A1D24] flex items-center justify-center"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.id)}
                              aria-label={`Quitar ${item.name}`}
                              className="w-9 h-11 lg:w-8 lg:h-9 rounded-lg flex items-center justify-center text-[#6D6557] hover:text-red-500 ml-0.5"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Fixed Bottom Checkout Zone */}
                <div className="p-2.5 sm:p-3 border-t border-black/10 dark:border-white/10 bg-[#FAF7F2]/90 dark:bg-[#0E1015]/95 space-y-2 shrink-0">
                  {/* Subtotal (shown when discounted), Discount, TOTAL */}
                  <div className="space-y-1 text-xs">
                    {activeDiscount > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-[#6D6557] dark:text-[#ACA391]">Subtotal</span>
                        <span className="font-mono tabular-nums font-semibold">
                          {formatUSD(grossSubtotal)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="pos-discount-input" className="text-[#6D6557] dark:text-[#ACA391]">
                        Descuento ($)
                      </label>
                      <input
                        id="pos-discount-input"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={activeDiscount || ''}
                        placeholder="0.00"
                        onChange={(e) => handleDiscountChange(Number(e.target.value) || 0)}
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-black/12 dark:border-white/15 bg-white dark:bg-[#161920] text-right font-mono tabular-nums text-base md:text-xs focus:outline-none focus:border-[#C89F46]"
                      />
                    </div>
                    <div className="flex items-baseline justify-between pt-1 border-t border-black/8 dark:border-white/8">
                      <span className="text-sm font-bold font-display">TOTAL</span>
                      <span
                        data-testid="pos-table-total"
                        className="text-2xl font-bold font-mono tabular-nums text-[#8A5E14] dark:text-[#F1D99A]"
                      >
                        {formatUSD(totals.total)}
                      </span>
                    </div>
                  </div>

                  {/* Quick Payment Method Selector */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'efectivo' as const, label: 'Efectivo', icon: Banknote },
                      { id: 'digital' as const, label: 'Transf./Tarj.', icon: CreditCard },
                      { id: 'fiado' as const, label: 'Fiado', icon: Users },
                    ].map((pm) => {
                      const Icon = pm.icon;
                      const active = paymentMethod === pm.id;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setPaymentMethod(pm.id)}
                          className={`btn-tactile min-h-[48px] py-2 px-1.5 rounded-xl border text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 ${
                            active
                              ? 'btn-primary'
                              : 'bg-white dark:bg-[#161920] border-black/10 dark:border-white/12 text-[#2D2820] dark:text-[#EAE4D6]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span className="whitespace-nowrap">{pm.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Efectivo: Recibido + billetes rápidos + Vuelto / Cambio */}
                  {paymentMethod === 'efectivo' && activeItems.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="pos-cash-received"
                          className="text-xs font-semibold text-[#6D6557] dark:text-[#ACA391] whitespace-nowrap"
                        >
                          Recibido
                        </label>
                        <input
                          id="pos-cash-received"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          value={cashReceivedInput}
                          placeholder={totals.total.toFixed(2)}
                          onChange={(e) => setCashReceivedInput(e.target.value)}
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#161920] text-right font-mono tabular-nums text-base md:text-sm font-bold text-[#181512] dark:text-[#F1D99A] focus:outline-none focus:border-[#C89F46]"
                        />
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {[5, 10, 20, 50, totals.total].map((bill, idx) => (
                          <button
                            key={`${bill}_${idx}`}
                            type="button"
                            onClick={() => setCashReceivedInput(bill.toFixed(2))}
                            className="btn-tactile min-h-[42px] px-1 py-1.5 rounded-xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#1A1D24] text-[11px] xl:text-xs font-mono font-bold whitespace-nowrap"
                          >
                            {idx === 4 ? 'Exacto' : `$${bill}`}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-baseline justify-between text-xs pt-0.5">
                        <span className="font-semibold text-[#5A5246] dark:text-[#CFC6B4]">
                          Vuelto / Cambio
                        </span>
                        <span className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatUSD(changePreview)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Transferencia / Tarjeta */}
                  {paymentMethod === 'digital' && activeItems.length > 0 && (
                    <div className="space-y-1.5 text-[11px]">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDigitalSubMethod('transferencia')}
                          className={`py-1.5 rounded-lg border font-semibold ${
                            digitalSubMethod === 'transferencia'
                              ? 'bg-[#C89F46]/20 border-[#C89F46] text-[#8A5E14] dark:text-[#F1D99A]'
                              : 'border-black/10 dark:border-white/12 text-[#6D6557] dark:text-[#ACA391]'
                          }`}
                        >
                          Transferencia
                        </button>
                        <button
                          type="button"
                          onClick={() => setDigitalSubMethod('tarjeta')}
                          className={`py-1.5 rounded-lg border font-semibold ${
                            digitalSubMethod === 'tarjeta'
                              ? 'bg-[#C89F46]/20 border-[#C89F46] text-[#8A5E14] dark:text-[#F1D99A]'
                              : 'border-black/10 dark:border-white/12 text-[#6D6557] dark:text-[#ACA391]'
                          }`}
                        >
                          Tarjeta
                        </button>
                      </div>
                      {digitalSubMethod === 'transferencia' && (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              value={transferBank}
                              onChange={(e) => setTransferBank(e.target.value)}
                              aria-label="Banco destino"
                              className="px-2 py-1.5 rounded-lg border border-black/12 dark:border-white/15 bg-white dark:bg-[#161920] text-[11px]"
                            >
                              {bankOptions.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={transferRef}
                              onChange={(e) => setTransferRef(e.target.value)}
                              placeholder="Ref. (opc.)"
                              className="px-2 py-1.5 rounded-lg border border-black/12 dark:border-white/15 bg-white dark:bg-[#161920] font-mono text-[11px]"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => cameraProofInputRef.current?.click()}
                              className="flex-1 py-1.5 rounded-lg border border-[#C89F46]/40 bg-[#C89F46]/10 text-[#8A5E14] dark:text-[#F1D99A] font-semibold inline-flex items-center justify-center gap-1"
                            >
                              <Camera className="w-3.5 h-3.5" />
                              <span>Foto</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => galleryProofInputRef.current?.click()}
                              className="flex-1 py-1.5 rounded-lg border border-black/12 dark:border-white/15 font-medium inline-flex items-center justify-center gap-1"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>Subir</span>
                            </button>
                            {transferProofPreview && (
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold px-1">
                                Lista
                              </span>
                            )}
                          </div>
                          <input
                            ref={cameraProofInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => void handleProofFileSelected(e.target.files?.[0])}
                          />
                          <input
                            ref={galleryProofInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => void handleProofFileSelected(e.target.files?.[0])}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Fiado (vinculado a módulo de clientes con el nombre de la mesa) */}
                  {paymentMethod === 'fiado' && activeItems.length > 0 && (
                    <div className="space-y-1 text-[11px]">
                      <select
                        value={fiadoCustomerId}
                        onChange={(e) => setFiadoCustomerId(e.target.value)}
                        aria-label="Cliente para fiado"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-black/12 dark:border-white/15 bg-white dark:bg-[#161920] text-xs"
                      >
                        <option value="">
                          Cargar a &ldquo;{activeTable.customerName || 'Cliente'}&rdquo;
                        </option>
                        {state.customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} (Saldo: {formatUSD(c.balance)})
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#6D6557] dark:text-[#ACA391]">
                        Se registrará automáticamente en el módulo de Fiados.
                      </p>
                    </div>
                  )}

                  {/* Primary High-Contrast CTA */}
                  <button
                    type="button"
                    data-testid="charge-table-button"
                    onClick={() => void handleCheckoutTable()}
                    disabled={isProcessingCheckout || activeItems.length === 0}
                    className="btn-primary w-full min-h-[52px] py-3.5 px-4 rounded-xl text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 disabled:opacity-40"
                  >
                    <Check className="w-5 h-5 shrink-0" />
                    <span>
                      {isProcessingCheckout
                        ? 'COBRANDO...'
                        : activeItems.length > 0
                          ? `COBRAR MESA · ${formatUSD(totals.total)}`
                          : 'COBRAR MESA'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* Phone sticky summary bar when browsing products (hidden on iPad/desktop) */}
      {posSubTab === 'venta' && mobileTab === 'productos' && activeTable && (
        <div className="md:hidden fixed bottom-[calc(62px+env(safe-area-inset-bottom,0px))] left-2.5 right-2.5 z-30">
          <button
            type="button"
            onClick={() => setMobileTab('cuenta')}
            className="btn-primary w-full min-h-[52px] py-3 px-4 rounded-2xl flex items-center justify-between text-sm font-bold shadow-2xl"
          >
            <span className="truncate pr-2">
              {activeTable.customerName || activeTable.name} · {getTableItemCount(activeTable)}{' '}
              {getTableItemCount(activeTable) === 1 ? 'prod.' : 'prods.'}
            </span>
            <span className="font-mono tabular-nums shrink-0 inline-flex items-center gap-1.5">
              <span>{formatUSD(totals.total)}</span>
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* Modals */}
      {openTableModal && (
        <OpenTableModal
          mode={openTableModal.mode}
          initialTable={openTableModal.table}
          zones={state.zones}
          customers={state.customers}
          suggestedName={openTableModal.table?.name || suggestedNewTableName}
          onSave={handleSaveOpenTable}
          onClose={() => setOpenTableModal(null)}
        />
      )}

      {preAccountOpen && activeTable && (
        <PreAccountModal
          table={activeTable}
          config={state.config}
          onClose={() => setPreAccountOpen(false)}
        />
      )}

      {splitModalOpen && activeTable && (
        <SplitAccountModal
          table={activeTable}
          onConfirmSplit={handleConfirmSplit}
          onClose={() => setSplitModalOpen(false)}
        />
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={handleBarcodeDetected}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
