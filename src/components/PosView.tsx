import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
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
  LayoutGrid,
  Minus,
  PanelsTopLeft,
  Plus,
  Receipt,
  ScanBarcode,
  Search,
  ShoppingBag,
  ShoppingCart,
  Star,
  Trash2,
  Upload,
  UserPlus,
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
  SaleMode,
} from '../types/domain';
import {
  applySaleToState,
  computeSaleTotals,
  deleteSaleFromState,
  formatDateTime,
  formatUSD,
  resolveBusinessBankNames,
  round2,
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
import { BarcodeScannerModal, playScannerBeep } from './BarcodeScannerModal';
import type { LightboxPayload } from './MediaLightboxModal';
import { useUiFeedback } from './ToastContext';

interface PosViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenReceipt: (sale: Sale, initialTab?: 'ticket' | 'ride' | 'xml') => void;
  onOpenLightbox?: (payload: LightboxPayload) => void;
  onNavigate?: (module: ModuleId) => void;
  activeStaffName?: string;
}

type ActiveAccountType = 'barra_rapida' | 'para_llevar' | 'mesa';
type CheckoutMethod = 'efectivo' | 'transferencia' | 'mixto' | 'fiado';

function ProductCardThumb({ product }: { product: Product }) {
  const fallback = getDefaultProductImage(product);
  const url = useMediaUrl(product.mediaId, product.imageUrl || fallback);
  const [broken, setBroken] = useState(false);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-[#0A0A0C] border border-[#E5DFD2] dark:border-[#D4AF37]/20">
      <img
        src={broken || !url ? fallback : url}
        alt={product.name}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setBroken(true)}
        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
      />
      <span
        className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums font-semibold ${
          product.stockUnits <= product.minStockUnits
            ? 'bg-red-600/90 text-white'
            : 'bg-black/75 text-[#F5D77F] border border-[#D4AF37]/35'
        }`}
      >
        {product.stockUnits}
      </span>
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

  // Top tab: simultaneous 3-column POS vs quick sales history
  const [posSubTab, setPosSubTab] = useState<'venta' | 'historial'>('venta');

  // Left panel layout: sidebar vs top strip (persisted in config)
  const tablesLayout = state.config.posTablesLayout || 'sidebar';

  // Active account ALWAYS starts in "Barra Rápida" (never blocks catalog!)
  const [activeAccount, setActiveAccount] = useState<ActiveAccountType>('barra_rapida');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [zoneFilter, setZoneFilter] = useState<string>('todas');

  // Ephemeral carts for Barra Rápida & Para Llevar
  const [barraItems, setBarraItems] = useState<SaleLineItem[]>([]);
  const [barraCustomerName, setBarraCustomerName] = useState<string>('');
  const [barraDiscount, setBarraDiscount] = useState<number>(0);

  const [takeawayItems, setTakeawayItems] = useState<SaleLineItem[]>([]);
  const [takeawayCustomerName, setTakeawayCustomerName] = useState<string>('');
  const [takeawayDiscount, setTakeawayDiscount] = useState<number>(0);

  // Catalog filters & tools
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('todos');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Drag & Drop / Reorder mode
  const [reorderMode, setReorderMode] = useState(false);
  const [draftProductOrder, setDraftProductOrder] = useState<Product[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  // Mobile ticket drawer
  const [mobileTicketOpen, setMobileTicketOpen] = useState(false);

  // Table add/edit modal & Zone manager modal
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [tName, setTName] = useState('');
  const [tZoneId, setTZoneId] = useState(state.zones[0]?.id || 'zone_salon');
  const [tCapacity, setTCapacity] = useState('4');
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [newZoneName, setNewZoneName] = useState('');

  // Checkout Modal
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutMethod, setCheckoutMethod] = useState<CheckoutMethod>('efectivo');
  const [cashTenderedInput, setCashTenderedInput] = useState('');
  const [mixedCashInput, setMixedCashInput] = useState('');
  const [transferBank, setTransferBank] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [transferProofMediaId, setTransferProofMediaId] = useState('');
  const [transferProofPreview, setTransferProofPreview] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [newFiadoCustomerName, setNewFiadoCustomerName] = useState('');
  const [isProcessingCheckout, setIsProcessingCheckout] = useState(false);

  const cameraProofInputRef = useRef<HTMLInputElement | null>(null);
  const galleryProofInputRef = useRef<HTMLInputElement | null>(null);

  const activeTable = useMemo(
    () =>
      activeAccount === 'mesa'
        ? state.tables.find((t) => t.id === selectedTableId) || null
        : null,
    [activeAccount, selectedTableId, state.tables],
  );

  const effectiveMode: SaleMode = activeAccount === 'para_llevar' ? 'llevar' : 'local';

  // Derive active order data seamlessly for Barra Rápida, Para Llevar, or Mesa
  const activeItems = useMemo<SaleLineItem[]>(() => {
    if (activeAccount === 'barra_rapida') return barraItems;
    if (activeAccount === 'para_llevar') return takeawayItems;
    return activeTable?.items || [];
  }, [activeAccount, activeTable, barraItems, takeawayItems]);

  const activeCustomerName = useMemo<string>(() => {
    if (activeAccount === 'barra_rapida') return barraCustomerName;
    if (activeAccount === 'para_llevar') return takeawayCustomerName;
    return activeTable?.customerName || '';
  }, [activeAccount, activeTable, barraCustomerName, takeawayCustomerName]);

  const activeDiscount = useMemo<number>(() => {
    if (activeAccount === 'barra_rapida') return barraDiscount;
    if (activeAccount === 'para_llevar') return takeawayDiscount;
    return activeTable?.discount || 0;
  }, [activeAccount, activeTable, barraDiscount, takeawayDiscount]);

  const activeLabel = useMemo(() => {
    if (activeAccount === 'barra_rapida') return 'Barra Rápida';
    if (activeAccount === 'para_llevar') return 'Para Llevar';
    return activeTable?.name || 'Barra Rápida';
  }, [activeAccount, activeTable]);

  const totals = useMemo(
    () => computeSaleTotals(activeItems, activeDiscount),
    [activeItems, activeDiscount],
  );

  const orderedProducts = useMemo(() => {
    const base = reorderMode ? draftProductOrder : sortProductsByOrder(state.products.filter((p) => p.active));
    return base;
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

  const visibleTables = useMemo(() => {
    const list =
      zoneFilter === 'todas'
        ? state.tables
        : state.tables.filter((t) => t.zoneId === zoneFilter);
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
  }, [state.tables, zoneFilter]);

  const bankOptions = useMemo(() => resolveBusinessBankNames(state), [state]);

  // Helper to update the active order items
  const setActiveOrderItems = (updater: (prev: SaleLineItem[]) => SaleLineItem[]) => {
    if (activeAccount === 'barra_rapida') {
      setBarraItems(updater);
      return;
    }
    if (activeAccount === 'para_llevar') {
      setTakeawayItems(updater);
      return;
    }
    if (!activeTable) {
      setActiveAccount('barra_rapida');
      setBarraItems(updater);
      return;
    }
    const targetId = activeTable.id;
    onUpdateState((prev) => ({
      ...prev,
      tables: prev.tables.map((t) => {
        if (t.id !== targetId) return t;
        const nextItems = updater(t.items);
        return {
          ...t,
          items: nextItems,
          status: nextItems.length > 0 ? ('ocupada' as const) : ('libre' as const),
          openedAt: nextItems.length > 0 ? t.openedAt || new Date().toISOString() : undefined,
        };
      }),
    }));
  };

  const handleCustomerNameChange = (val: string) => {
    if (activeAccount === 'barra_rapida') {
      setBarraCustomerName(val);
    } else if (activeAccount === 'para_llevar') {
      setTakeawayCustomerName(val);
    } else if (activeTable) {
      const targetId = activeTable.id;
      onUpdateState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === targetId ? { ...t, customerName: val } : t,
        ),
      }));
    }
  };

  const handleDiscountChange = (val: number) => {
    const safe = Math.max(0, round2(val));
    if (activeAccount === 'barra_rapida') {
      setBarraDiscount(safe);
    } else if (activeAccount === 'para_llevar') {
      setTakeawayDiscount(safe);
    } else if (activeTable) {
      const targetId = activeTable.id;
      onUpdateState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => (t.id === targetId ? { ...t, discount: safe } : t)),
      }));
    }
  };

  const handleAddProduct = (product: Product) => {
    if (reorderMode) return;
    const price = effectiveMode === 'llevar' ? product.priceTakeaway : product.priceLocal;
    setActiveOrderItems((prev) => {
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
  };

  const handleAddCombo = (combo: Combo) => {
    const price = effectiveMode === 'llevar' ? combo.priceTakeaway : combo.priceLocal;
    const unitCost = combo.items.reduce((acc, ci) => {
      const prod = state.products.find((p) => p.id === ci.productId);
      return acc + (prod ? prod.unitCost * ci.units : 0);
    }, 0);
    setActiveOrderItems((prev) => {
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
  };

  const handleUpdateQty = (lineId: string, delta: number) => {
    setActiveOrderItems((prev) =>
      prev
        .map((i) => (i.id === lineId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0),
    );
  };

  const handleClearOrder = async () => {
    if (activeItems.length === 0 && !activeCustomerName) return;
    const ok = await confirm({
      title: `Limpiar ${activeLabel}`,
      message: '¿Deseas vaciar los productos de la orden actual?',
      confirmLabel: 'Limpiar orden',
      danger: true,
    });
    if (!ok) return;
    if (activeAccount === 'barra_rapida') {
      setBarraItems([]);
      setBarraCustomerName('');
      setBarraDiscount(0);
    } else if (activeAccount === 'para_llevar') {
      setTakeawayItems([]);
      setTakeawayCustomerName('');
      setTakeawayDiscount(0);
    } else if (activeTable) {
      const targetId = activeTable.id;
      onUpdateState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === targetId
            ? {
                ...t,
                items: [],
                status: 'libre' as const,
                customerId: '',
                customerName: '',
                openedAt: undefined,
                discount: 0,
              }
            : t,
        ),
      }));
    }
    showToast('Orden vaciada', 'info');
  };

  // 1-click Move Order between Barra Rápida, Para Llevar, and any Mesa
  const handleMoveOrderTo = (destValue: string) => {
    if (!destValue || activeItems.length === 0) return;

    const currentItemsCopy = activeItems.map((i) => ({ ...i }));
    const currentCustomerCopy = activeCustomerName;
    const currentDiscountCopy = activeDiscount;

    const mergeInto = (targetList: SaleLineItem[]) => {
      const merged = targetList.map((i) => ({ ...i }));
      for (const item of currentItemsCopy) {
        const match = merged.find(
          (m) => m.kind === item.kind && m.refId === item.refId && m.presentationLabel === item.presentationLabel,
        );
        if (match) match.quantity += item.quantity;
        else merged.push(item);
      }
      return merged;
    };

    // Clear source first
    const clearSource = (prev: AppState): AppState => {
      if (activeAccount === 'mesa' && activeTable) {
        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === activeTable.id
              ? {
                  ...t,
                  items: [],
                  status: 'libre' as const,
                  customerId: '',
                  customerName: '',
                  openedAt: undefined,
                  discount: 0,
                }
              : t,
          ),
        };
      }
      return prev;
    };

    if (activeAccount === 'barra_rapida') {
      setBarraItems([]);
      setBarraCustomerName('');
      setBarraDiscount(0);
    } else if (activeAccount === 'para_llevar') {
      setTakeawayItems([]);
      setTakeawayCustomerName('');
      setTakeawayDiscount(0);
    }

    if (destValue === 'barra_rapida') {
      onUpdateState(clearSource);
      setBarraItems((prev) => mergeInto(prev));
      setBarraCustomerName((prev) => prev || currentCustomerCopy);
      setBarraDiscount((prev) => round2(prev + currentDiscountCopy));
      setActiveAccount('barra_rapida');
      showToast('Pedido movido a Barra Rápida');
    } else if (destValue === 'para_llevar') {
      onUpdateState(clearSource);
      setTakeawayItems((prev) => mergeInto(prev));
      setTakeawayCustomerName((prev) => prev || currentCustomerCopy);
      setTakeawayDiscount((prev) => round2(prev + currentDiscountCopy));
      setActiveAccount('para_llevar');
      showToast('Pedido movido a Para Llevar');
    } else {
      const targetTable = state.tables.find((t) => t.id === destValue);
      if (!targetTable) return;
      onUpdateState((prev) => {
        const afterClear = clearSource(prev);
        return {
          ...afterClear,
          tables: afterClear.tables.map((t) =>
            t.id === destValue
              ? {
                  ...t,
                  items: mergeInto(t.items),
                  customerName: t.customerName || currentCustomerCopy,
                  discount: round2((t.discount || 0) + currentDiscountCopy),
                  status: 'ocupada' as const,
                  openedAt: t.openedAt || new Date().toISOString(),
                }
              : t,
          ),
        };
      });
      setSelectedTableId(destValue);
      setActiveAccount('mesa');
      showToast(`Pedido movido a ${targetTable.name}`);
    }
  };

  // Barcode scan detection -> finds product by SKU/name and adds immediately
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
    showToast(`${matched.name} agregado a ${activeLabel}`);
  };

  // Reorder Mode functions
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

  // Table CRUD — IMMEDIATE Firestore delete + clears matching openTabs so NEVER resurrects!
  const openCreateTable = () => {
    setEditingTable(null);
    setTName(`Mesa ${state.tables.length + 1}`);
    setTZoneId(state.zones[0]?.id || 'zone_salon');
    setTCapacity('4');
    setTableModalOpen(true);
  };

  const openEditTable = (table: RestaurantTable) => {
    setEditingTable(table);
    setTName(table.name);
    setTZoneId(table.zoneId);
    setTCapacity(String(table.capacity));
    setTableModalOpen(true);
  };

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tName.trim();
    if (!clean) return;

    const record: RestaurantTable = editingTable
      ? { ...editingTable, name: clean, zoneId: tZoneId, capacity: Math.max(1, Number(tCapacity) || 4) }
      : {
          id: `table_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: clean,
          zoneId: tZoneId,
          capacity: Math.max(1, Number(tCapacity) || 4),
          status: 'libre',
          customerId: '',
          customerName: '',
          items: [],
          notes: '',
        };

    onUpdateState((prev) => ({
      ...prev,
      tables: editingTable
        ? prev.tables.map((t) => (t.id === record.id ? record : t))
        : [...prev.tables, record],
    }));
    void saveTableToFirestore(record);
    showToast(editingTable ? `${record.name} actualizada` : `${record.name} creada`);
    setTableModalOpen(false);
  };

  const handleDeleteTable = async (table: RestaurantTable) => {
    const ok = await confirm({
      title: `Eliminar ${table.name}`,
      message:
        table.items.length > 0
          ? `${table.name} tiene ${table.items.length} ítem(s) abiertos. ¿Seguro que deseas eliminarla definitivamente?`
          : `¿Eliminar ${table.name} definitivamente?`,
      confirmLabel: 'Eliminar mesa',
      danger: true,
    });
    if (!ok) return;

    // 1. Delete locally & clean any matching openTabs entry
    onUpdateState((prev) => ({
      ...prev,
      tables: prev.tables.filter((t) => t.id !== table.id),
      openTabs: prev.openTabs.filter((ot) => ot.id !== table.id && ot.label !== table.name),
    }));

    // 2. If active table was deleted, smoothly fall back to Barra Rápida
    if (activeAccount === 'mesa' && selectedTableId === table.id) {
      setActiveAccount('barra_rapida');
      setSelectedTableId('');
    }

    // 3. Delete immediately from Firestore + record in deleted-table tombstone set
    await deleteTableFromFirestore(table.id);
    showToast(`${table.name} eliminada definitivamente`, 'info');
  };

  const handleAddZone = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newZoneName.trim();
    if (!clean) return;
    onUpdateState((prev) => ({
      ...prev,
      zones: [
        ...prev.zones,
        { id: `zone_${Date.now()}`, name: clean, order: prev.zones.length + 1 },
      ],
    }));
    setNewZoneName('');
    showToast(`Zona "${clean}" agregada`);
  };

  const handleDeleteZone = (zoneId: string) => {
    if (state.zones.length <= 1) {
      showToast('Debe existir al menos una zona', 'warning');
      return;
    }
    const fallbackZoneId = state.zones.find((z) => z.id !== zoneId)?.id || state.zones[0].id;
    onUpdateState((prev) => ({
      ...prev,
      zones: prev.zones.filter((z) => z.id !== zoneId),
      tables: prev.tables.map((t) => (t.zoneId === zoneId ? { ...t, zoneId: fallbackZoneId } : t)),
    }));
    if (zoneFilter === zoneId) setZoneFilter('todas');
  };

  const handleToggleTablesLayout = () => {
    const next = tablesLayout === 'sidebar' ? 'top' : 'sidebar';
    onUpdateState((prev) => ({
      ...prev,
      config: { ...prev.config, posTablesLayout: next },
    }));
  };

  // Checkout helpers
  const openCheckout = () => {
    if (activeItems.length === 0) {
      showToast('Agrega al menos un producto para cobrar', 'warning');
      return;
    }
    setCheckoutMethod('efectivo');
    setCashTenderedInput(totals.total.toFixed(2));
    setMixedCashInput('');
    setTransferBank(bankOptions[0] || '');
    setTransferRef('');
    setTransferProofMediaId('');
    setTransferProofPreview('');
    setSelectedCustomerId('');
    setNewFiadoCustomerName(activeCustomerName || '');
    setCheckoutOpen(true);
  };

  const handleProofFileSelected = async (file: File | undefined) => {
    if (!file) return;
    try {
      const preview = await compressImageFileToDataUrl(file, 900, 0.72);
      setTransferProofPreview(preview);
      const asset = await saveMediaAsset({ file, kind: 'transfer' });
      setTransferProofMediaId(asset.id);
      showToast('Comprobante capturado y comprimido');
    } catch {
      showToast('No se pudo procesar la foto del comprobante', 'warning');
    }
  };

  const handleConfirmCheckout = async () => {
    if (isProcessingCheckout || activeItems.length === 0) return;
    setIsProcessingCheckout(true);
    try {
      const total = totals.total;
      let cashPaid = 0;
      let transferPaid = 0;
      let fiadoAmount = 0;
      let changeGiven = 0;
      let customerId = '';
      let customerName = activeCustomerName.trim() || 'Consumidor Final';

      if (checkoutMethod === 'efectivo') {
        const tendered = round2(Math.max(0, Number(cashTenderedInput) || 0));
        if (tendered < total) {
          showToast(`El monto recibido (${formatUSD(tendered)}) es menor al total`, 'warning');
          setIsProcessingCheckout(false);
          return;
        }
        cashPaid = total;
        changeGiven = round2(tendered - total);
      } else if (checkoutMethod === 'transferencia') {
        transferPaid = total;
      } else if (checkoutMethod === 'mixto') {
        const cPart = round2(Math.max(0, Math.min(total, Number(mixedCashInput) || 0)));
        const tPart = round2(total - cPart);
        cashPaid = cPart;
        transferPaid = tPart;
      } else if (checkoutMethod === 'fiado') {
        fiadoAmount = total;
        if (selectedCustomerId) {
          const found = state.customers.find((c) => c.id === selectedCustomerId);
          if (found) {
            customerId = found.id;
            customerName = found.name;
          }
        } else if (newFiadoCustomerName.trim()) {
          const cleanNewName = newFiadoCustomerName.trim();
          const newCust: Customer = {
            id: `cust_${Date.now()}`,
            name: cleanNewName,
            idType: 'consumidor_final',
            idNumber: '',
            phone: '',
            email: '',
            address: '',
            creditLimit: 200,
            balance: 0,
          };
          customerId = newCust.id;
          customerName = newCust.name;
          onUpdateState((prev) => ({
            ...prev,
            customers: [newCust, ...prev.customers],
          }));
        } else {
          showToast('Selecciona o escribe el nombre del cliente para el fiado', 'warning');
          setIsProcessingCheckout(false);
          return;
        }
      }

      const now = new Date().toISOString();
      const saleId = `sale_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

      let createdSale: Sale | null = null;
      const checkoutTableId = activeAccount === 'mesa' && activeTable ? activeTable.id : undefined;

      onUpdateState((prev) => {
        const { nextState, sale } = applySaleToState(prev, {
          saleId,
          createdAt: now,
          mode: effectiveMode,
          tableId: checkoutTableId,
          serverName: activeStaffName,
          tabLabel: activeLabel,
          customerId,
          customerName,
          customerIdType: 'consumidor_final',
          customerIdNumber: '9999999999999',
          customerEmail: '',
          customerPhone: '',
          customerAddress: '',
          items: activeItems,
          discount: activeDiscount,
          cashPaid,
          transferPaid,
          cardPaid: 0,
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

      // Reset cleared cart
      if (activeAccount === 'barra_rapida') {
        setBarraItems([]);
        setBarraCustomerName('');
        setBarraDiscount(0);
      } else if (activeAccount === 'para_llevar') {
        setTakeawayItems([]);
        setTakeawayCustomerName('');
        setTakeawayDiscount(0);
      } else if (checkoutTableId) {
        const cleanTable = state.tables.find((t) => t.id === checkoutTableId);
        if (cleanTable) {
          void saveTableToFirestore({
            ...cleanTable,
            status: 'libre',
            items: [],
            customerId: '',
            customerName: '',
            openedAt: undefined,
            discount: 0,
            notes: '',
          });
        }
      }

      setCheckoutOpen(false);
      setMobileTicketOpen(false);
      showToast(
        changeGiven > 0
          ? `Venta cobrada · Cambio ${formatUSD(changeGiven)}`
          : `Venta cobrada · ${formatUSD(total)}`,
      );
      if (createdSale) {
        onOpenReceipt(createdSale, 'ticket');
      }
    } finally {
      setIsProcessingCheckout(false);
    }
  };

  const tenderedNum = round2(Number(cashTenderedInput) || 0);
  const cashChangePreview = round2(Math.max(0, tenderedNum - totals.total));
  const mixedCashNum = round2(Math.max(0, Math.min(totals.total, Number(mixedCashInput) || 0)));
  const mixedTransferPreview = round2(Math.max(0, totals.total - mixedCashNum));

  // Render Left Accounts & Tables column (or top strip)
  const renderTablesPanel = () => {
    const isTop = tablesLayout === 'top';
    const barraTotal = computeSaleTotals(barraItems, barraDiscount).total;
    const takeawayTotal = computeSaleTotals(takeawayItems, takeawayDiscount).total;

    return (
      <section
        aria-label="Mesas y Cuentas en Vivo"
        className={`surface-card rounded-xl p-3 flex flex-col gap-2.5 ${
          isTop ? 'w-full' : 'lg:w-[250px] xl:w-[270px] shrink-0 lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-92px)] overflow-y-auto'
        }`}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5DFD2] dark:border-[#D4AF37]/15">
          <h3 className="text-xs font-semibold font-display uppercase tracking-wider text-[#9A6B12] dark:text-[#F5D77F] whitespace-nowrap">
            Mesas
          </h3>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleTablesLayout}
              title={isTop ? 'Cambiar a Columna Lateral' : 'Cambiar a Tira Superior'}
              className="btn-tactile p-1 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-[#52525B] dark:text-[#D6D3C9] hover:border-[#D4AF37]/60"
            >
              {isTop ? <PanelsTopLeft className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setZoneModalOpen(true)}
              title="Gestionar zonas"
              className="btn-tactile px-1.5 py-1 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-[10px] font-medium text-[#52525B] dark:text-[#D6D3C9]"
            >
              Zonas
            </button>
            <button
              type="button"
              onClick={openCreateTable}
              className="btn-primary px-2 py-1 rounded-md text-[10px] font-semibold inline-flex items-center gap-0.5 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" /> Mesa
            </button>
          </div>
        </div>

        {/* Express Accounts: Barra Rápida (default active) + Para Llevar */}
        <div className={isTop ? 'flex flex-wrap gap-2' : 'grid grid-cols-2 gap-2'}>
          <button
            type="button"
            onClick={() => setActiveAccount('barra_rapida')}
            className={`btn-tactile text-left p-2.5 rounded-lg border transition-all ${
              activeAccount === 'barra_rapida'
                ? 'btn-primary border-[#F5D77F]'
                : 'bg-[#F7F6F2] dark:bg-[#0D0D11] border-[#E5DFD2] dark:border-[#D4AF37]/20 hover:border-[#D4AF37]/50'
            }`}
          >
            <p className="text-xs font-semibold truncate">Barra Rápida</p>
            <p
              className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                activeAccount === 'barra_rapida' ? 'text-[#0B0B0E]/80 font-semibold' : 'text-[#9A6B12] dark:text-[#F5D77F]'
              }`}
            >
              {barraItems.length > 0 ? formatUSD(barraTotal) : 'Activa'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveAccount('para_llevar')}
            className={`btn-tactile text-left p-2.5 rounded-lg border transition-all ${
              activeAccount === 'para_llevar'
                ? 'btn-primary border-[#F5D77F]'
                : 'bg-[#F7F6F2] dark:bg-[#0D0D11] border-[#E5DFD2] dark:border-[#D4AF37]/20 hover:border-[#D4AF37]/50'
            }`}
          >
            <p className="text-xs font-semibold truncate flex items-center gap-1">
              <ShoppingBag className="w-3 h-3 shrink-0" />
              <span>Para Llevar</span>
            </p>
            <p
              className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                activeAccount === 'para_llevar' ? 'text-[#0B0B0E]/80 font-semibold' : 'text-[#71717A] dark:text-[#A8A398]'
              }`}
            >
              {takeawayItems.length > 0 ? formatUSD(takeawayTotal) : 'Lista'}
            </p>
          </button>
        </div>

        {/* Zone filters */}
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setZoneFilter('todas')}
            className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
              zoneFilter === 'todas'
                ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#9A6B12] dark:text-[#F5D77F]'
                : 'border-[#E5DFD2] dark:border-[#D4AF37]/15 text-[#71717A] dark:text-[#A8A398]'
            }`}
          >
            Todas
          </button>
          {state.zones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setZoneFilter(z.id)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                zoneFilter === z.id
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#9A6B12] dark:text-[#F5D77F]'
                  : 'border-[#E5DFD2] dark:border-[#D4AF37]/15 text-[#71717A] dark:text-[#A8A398]'
              }`}
            >
              {z.name}
            </button>
          ))}
        </div>

        {/* Table Cards */}
        {visibleTables.length === 0 ? (
          <p className="text-[11px] text-[#71717A] dark:text-[#A8A398] text-center py-4 border border-dashed border-[#E5DFD2] dark:border-[#D4AF37]/20 rounded-lg">
            Sin mesas en esta zona. Usa &ldquo;+ Mesa&rdquo; para crear una.
          </p>
        ) : (
          <div className={isTop ? 'flex flex-wrap gap-2' : 'space-y-1.5'}>
            {visibleTables.map((table) => {
              const isSelected = activeAccount === 'mesa' && selectedTableId === table.id;
              const isOccupied = table.items.length > 0;
              const tTotal = computeSaleTotals(table.items, table.discount || 0).total;

              return (
                <div
                  key={table.id}
                  onClick={() => {
                    setSelectedTableId(table.id);
                    setActiveAccount('mesa');
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedTableId(table.id);
                      setActiveAccount('mesa');
                    }
                  }}
                  className={`group rounded-lg p-2.5 border transition-all cursor-pointer ${
                    isTop ? 'min-w-[155px]' : 'w-full'
                  } ${
                    isSelected
                      ? 'bg-[#D4AF37]/18 border-[#D4AF37] shadow-[0_0_0_1px_rgba(212,175,55,0.4)]'
                      : isOccupied
                        ? 'bg-[#1D1810] dark:bg-[#1D180F] border-[#D4AF37]/45 text-white'
                        : 'bg-[#F7F6F2] dark:bg-[#0D0D11] border-[#E5DFD2] dark:border-[#D4AF37]/15 hover:border-[#D4AF37]/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-semibold truncate ${
                          !isSelected && isOccupied
                            ? 'text-[#F5D77F]'
                            : 'text-[#161618] dark:text-[#F6F4EE]'
                        }`}
                      >
                        {table.name}
                      </p>
                      <p
                        className={`text-[10px] truncate ${
                          !isSelected && isOccupied
                            ? 'text-[#D6D3C9]'
                            : 'text-[#71717A] dark:text-[#A8A398]'
                        }`}
                      >
                        {table.customerName?.trim()
                          ? table.customerName
                          : isOccupied
                            ? `${table.items.length} ítems`
                            : state.zones.find((z) => z.id === table.zoneId)?.name || 'Salón'}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEditTable(table)}
                        aria-label={`Editar ${table.name}`}
                        className="p-1 rounded hover:bg-black/15 text-[#71717A] dark:text-[#A8A398] hover:text-[#D4AF37]"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTable(table)}
                        aria-label={`Eliminar ${table.name}`}
                        className="p-1 rounded hover:bg-red-500/15 text-[#71717A] dark:text-[#A8A398] hover:text-red-500"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span
                      className={`font-medium ${
                        isOccupied ? 'text-[#D4AF37]' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {isOccupied ? 'Ocupada' : 'Libre'}
                    </span>
                    <span className="font-mono tabular-nums font-semibold">
                      {isOccupied ? formatUSD(tTotal) : '$0.00'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  // Render Right Column: Ticket & Checkout
  const renderOrderTicket = (isMobileSheet = false) => (
    <section
      aria-label="Orden Actual / Ticket y Cobro"
      className={`surface-card rounded-xl p-4 flex flex-col gap-3 ${
        isMobileSheet
          ? 'w-full max-h-[85vh] overflow-y-auto'
          : 'hidden lg:flex lg:w-[320px] xl:w-[350px] shrink-0 lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-92px)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E5DFD2] dark:border-[#D4AF37]/15">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-[#9A6B12] dark:text-[#F5D77F]">
            Orden Actual
          </p>
          <h3 className="text-base font-semibold font-display truncate">{activeLabel}</h3>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {activeItems.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearOrder()}
              className="btn-tactile px-2 py-1 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10"
            >
              Limpiar
            </button>
          )}
          {isMobileSheet && (
            <button
              type="button"
              onClick={() => setMobileTicketOpen(false)}
              aria-label="Cerrar orden"
              className="p-1.5 rounded-lg text-[#71717A]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Customer Name input + 1-Click Move selector */}
      <div className="space-y-2">
        <input
          type="text"
          value={activeCustomerName}
          onChange={(e) => handleCustomerNameChange(e.target.value)}
          placeholder="Nombre del cliente (opcional)"
          className="w-full px-3 py-1.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-xs text-[#161618] dark:text-[#F6F4EE] focus:outline-none focus:border-[#D4AF37]"
        />

        {activeItems.length > 0 && (
          <div className="flex items-center gap-2">
            <label
              htmlFor={isMobileSheet ? 'move-order-mobile' : 'move-order-desktop'}
              className="text-[11px] font-medium text-[#71717A] dark:text-[#A8A398] whitespace-nowrap inline-flex items-center gap-1"
            >
              <ArrowRight className="w-3 h-3 text-[#D4AF37]" />
              Mover a:
            </label>
            <select
              id={isMobileSheet ? 'move-order-mobile' : 'move-order-desktop'}
              value=""
              onChange={(e) => handleMoveOrderTo(e.target.value)}
              className="flex-1 min-w-0 px-2 py-1 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-[11px] font-medium focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="">Elegir destino...</option>
              {activeAccount !== 'barra_rapida' && (
                <option value="barra_rapida">Barra Rápida</option>
              )}
              {activeAccount !== 'para_llevar' && (
                <option value="para_llevar">Para Llevar</option>
              )}
              {state.tables
                .filter((t) => !(activeAccount === 'mesa' && t.id === selectedTableId))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.items.length > 0 ? '(Ocupada)' : '(Libre)'}
                  </option>
                ))}
            </select>
          </div>
        )}
      </div>

      {/* Line items */}
      <div className="flex-1 overflow-y-auto space-y-2 min-h-[140px] max-h-[380px] pr-0.5">
        {activeItems.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center py-8 text-center text-xs text-[#71717A] dark:text-[#A8A398] gap-1.5">
            <ShoppingCart className="w-6 h-6 text-[#D4AF37]/60" />
            <p className="font-medium">Toca un producto del catálogo</p>
            <p className="text-[11px] opacity-80">Listo para vender al instante</p>
          </div>
        ) : (
          activeItems.map((item) => (
            <div
              key={item.id}
              className="p-2.5 rounded-lg bg-[#F7F6F2] dark:bg-[#0D0D11] border border-[#E5DFD2] dark:border-[#D4AF37]/15 flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">{item.name}</p>
                <p className="text-[11px] font-mono tabular-nums text-[#71717A] dark:text-[#A8A398]">
                  {formatUSD(item.unitPrice)} c/u
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleUpdateQty(item.id, -1)}
                  aria-label="Restar 1"
                  className="btn-tactile w-7 h-7 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-white dark:bg-[#17171E] flex items-center justify-center"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-6 text-center text-xs font-mono tabular-nums font-semibold">
                  {item.quantity}
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateQty(item.id, 1)}
                  aria-label="Sumar 1"
                  className="btn-tactile w-7 h-7 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-white dark:bg-[#17171E] flex items-center justify-center"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold w-14 text-right text-[#9A6B12] dark:text-[#F5D77F]">
                {formatUSD(item.unitPrice * item.quantity)}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Discount & Totals */}
      <div className="pt-3 border-t border-[#E5DFD2] dark:border-[#D4AF37]/15 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#71717A] dark:text-[#A8A398]">Descuento ($)</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={activeDiscount || ''}
            placeholder="0.00"
            onChange={(e) => handleDiscountChange(Number(e.target.value) || 0)}
            className="w-24 px-2 py-1 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-right font-mono tabular-nums text-xs focus:outline-none focus:border-[#D4AF37]"
          />
        </div>
        <div className="flex justify-between">
          <span className="text-[#71717A] dark:text-[#A8A398]">Subtotal</span>
          <span className="font-mono tabular-nums">{formatUSD(totals.subtotal + totals.taxTotal)}</span>
        </div>
        <div className="flex justify-between items-baseline pt-1">
          <span className="text-sm font-semibold font-display">Total a Cobrar</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-[#9A6B12] dark:text-[#F5D77F]">
            {formatUSD(totals.total)}
          </span>
        </div>
        <button
          type="button"
          onClick={openCheckout}
          disabled={activeItems.length === 0}
          className="btn-primary w-full py-3 rounded-xl text-sm font-bold disabled:opacity-40 flex items-center justify-center gap-2"
        >
          <Banknote className="w-4 h-4" />
          <span>Cobrar {activeItems.length > 0 ? formatUSD(totals.total) : ''}</span>
        </button>
      </div>
    </section>
  );

  return (
    <div className="space-y-3">
      {/* Compact Sub-bar: Venta / Historial */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPosSubTab('venta')}
            className={`btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              posSubTab === 'venta'
                ? 'btn-primary'
                : 'surface-card text-[#52525B] dark:text-[#D4D4D8]'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Venta</span>
          </button>
          <button
            type="button"
            onClick={() => setPosSubTab('historial')}
            className={`btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              posSubTab === 'historial'
                ? 'btn-primary'
                : 'surface-card text-[#52525B] dark:text-[#D6D3C9]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Historial ({state.sales.length})</span>
          </button>
        </div>

        <span className="text-[11px] font-medium text-[#71717A] dark:text-[#A8A398]">
          Cuenta activa: <strong className="text-[#9A6B12] dark:text-[#F5D77F]">{activeLabel}</strong>
          {' · '}Precio {effectiveMode === 'llevar' ? 'Para llevar' : 'Local'}
        </span>
      </div>

      {posSubTab === 'historial' ? (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-[#E5DFD2] dark:border-[#D4AF37]/15 bg-[#F7F6F2] dark:bg-[#0D0D11] text-[#71717A] dark:text-[#A8A398]">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Comprobante</th>
                  <th className="text-left px-4 py-2.5 font-medium">Cuenta / Cliente</th>
                  <th className="text-left px-4 py-2.5 font-medium">Pago</th>
                  <th className="text-right px-4 py-2.5 font-medium">Total</th>
                  <th className="text-right px-4 py-2.5 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD2] dark:divide-[#D4AF37]/10">
                {state.sales.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[#71717A] dark:text-[#A8A398]">
                      Aún no hay ventas registradas.
                    </td>
                  </tr>
                ) : (
                  state.sales.slice(0, 60).map((sale) => (
                    <tr key={sale.id} className={sale.status === 'anulada' ? 'opacity-50 line-through' : ''}>
                      <td className="px-4 py-2.5 font-mono">
                        <p className="font-semibold">{sale.invoiceSequential}</p>
                        <p className="text-[10px] text-[#71717A]">{formatDateTime(sale.createdAt)}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium">{sale.tabLabel} · {sale.customerName}</p>
                        {sale.notes && (
                          <p className="text-[10px] text-[#71717A]">Nota: {sale.notes}</p>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {[
                          sale.cashPaid > 0 ? `Ef. ${formatUSD(sale.cashPaid)}` : '',
                          sale.transferPaid > 0 ? `Tr. ${formatUSD(sale.transferPaid)}` : '',
                          sale.fiadoAmount > 0 ? `Fiado ${formatUSD(sale.fiadoAmount)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' + ')}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#9A6B12] dark:text-[#F5D77F]">
                        {formatUSD(sale.total)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(sale, 'ticket')}
                            className="p-1.5 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20"
                            title="Ver ticket"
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
                              className="p-1.5 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-[#9A6B12] dark:text-[#F5D77F]"
                              title="Ver comprobante"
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
                                  message: 'Se devolverá el stock al inventario y se reversará el movimiento en caja.',
                                  confirmLabel: 'Anular venta',
                                  danger: true,
                                });
                                if (!ok) return;
                                onUpdateState((prev) => voidSaleInState(prev, sale.id, 'Anulada desde POS'));
                                showToast('Venta anulada', 'info');
                              }}
                              className="p-1.5 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-amber-600"
                              title="Anular"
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
                            className="p-1.5 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-red-600"
                            title="Eliminar"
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
      ) : (
        /* Simultaneous 3-column POS */
        <div
          className={`flex gap-3 ${
            tablesLayout === 'top' ? 'flex-col' : 'flex-col lg:flex-row lg:items-start'
          }`}
        >
          {tablesLayout === 'top' && renderTablesPanel()}

          <div className="flex flex-col lg:flex-row lg:items-start gap-3 flex-1 min-w-0">
            {tablesLayout === 'sidebar' && renderTablesPanel()}

            {/* CENTER COLUMN: Catalog (always active) */}
            <section aria-label="Catálogo de productos" className="flex-1 min-w-0 space-y-3">
              {/* Search + Scan + Reorder toolbar */}
              <div className="surface-card rounded-xl p-2.5 flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar producto, marca o SKU..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-xs text-[#161618] dark:text-[#F6F4EE] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="btn-tactile px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-[#F7F6F2] dark:bg-[#14141A] text-xs font-semibold text-[#161618] dark:text-[#F5D77F] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ScanBarcode className="w-4 h-4" />
                  <span>Escanear</span>
                </button>
                {!reorderMode ? (
                  <button
                    type="button"
                    onClick={startReorderMode}
                    className="btn-tactile px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs font-medium text-[#52525B] dark:text-[#D6D3C9] hover:border-[#D4AF37]/50 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                    <span>Ordenar</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleSaveOrder()}
                      disabled={savingOrder}
                      className="btn-primary px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{savingOrder ? 'Guardando...' : 'Guardar orden'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReorderMode(false)}
                      className="btn-tactile px-2.5 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>

              {reorderMode && (
                <div className="px-3 py-2 rounded-lg bg-[#D4AF37]/12 border border-[#D4AF37]/35 text-[11px] font-medium text-[#9A6B12] dark:text-[#F5D77F]">
                  Modo ordenar activo: arrastra tarjetas en PC o usa ◀ / ▶ / ★ para fijar el orden de tu catálogo.
                </div>
              )}

              {/* Category Tabs */}
              {!reorderMode && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {[
                    { id: 'todos', name: 'Todos' },
                    ...state.categories.map((c) => ({ id: c.id, name: c.name })),
                    { id: 'combos', name: 'Combos' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border ${
                        categoryFilter === cat.id
                          ? 'btn-primary'
                          : 'bg-white dark:bg-[#141419] border-[#E5DFD2] dark:border-[#D4AF37]/15 text-[#52525B] dark:text-[#B8B4A8]'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Product Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
                {filteredProducts.map((product, idx) => {
                  const displayPrice =
                    effectiveMode === 'llevar' ? product.priceTakeaway : product.priceLocal;

                  return (
                    <div
                      key={product.id}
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
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (!reorderMode && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          handleAddProduct(product);
                        }
                      }}
                      className={`group surface-card surface-card-hover rounded-xl p-2 flex flex-col gap-2 cursor-pointer select-none ${
                        reorderMode ? 'border-[#D4AF37]/50 cursor-grab active:cursor-grabbing' : 'active:scale-[0.98]'
                      }`}
                    >
                      <ProductCardThumb product={product} />
                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
                        <div>
                          <p className="text-[11px] font-semibold leading-tight line-clamp-2 text-[#18181B] dark:text-[#F4F3EF]">
                            {product.name}
                          </p>
                          <p className="text-[10px] font-mono text-[#71717A] dark:text-[#8E8777] truncate mt-0.5">
                            {product.sku}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-sm font-bold font-mono tabular-nums text-[#8C6218] dark:text-[#EBD49A] whitespace-nowrap">
                            {formatUSD(displayPrice)}
                          </span>
                          <span className="text-[10px] font-mono text-[#71717A] dark:text-[#A1A1AA] whitespace-nowrap">
                            {product.stockUnits} u.
                          </span>
                        </div>
                      </div>

                      {reorderMode && (
                        <div
                          className="grid grid-cols-3 gap-1 pt-1 border-t border-[#E5DFD2] dark:border-[#D4AF37]/15"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => moveDraftProduct(idx, idx - 1)}
                            disabled={idx === 0}
                            aria-label="Mover izquierda"
                            className="p-1 rounded bg-[#F7F6F2] dark:bg-[#0D0D11] border border-[#E5DFD2] dark:border-[#D4AF37]/20 flex items-center justify-center disabled:opacity-30"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveDraftProduct(idx, 0)}
                            disabled={idx === 0}
                            aria-label="Enviar al inicio"
                            className="p-1 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#9A6B12] dark:text-[#F5D77F] flex items-center justify-center disabled:opacity-30"
                          >
                            <Star className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveDraftProduct(idx, idx + 1)}
                            disabled={idx === draftProductOrder.length - 1}
                            aria-label="Mover derecha"
                            className="p-1 rounded bg-[#F7F6F2] dark:bg-[#0D0D11] border border-[#E5DFD2] dark:border-[#D4AF37]/20 flex items-center justify-center disabled:opacity-30"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {filteredCombos.map((combo) => {
                  const displayPrice =
                    effectiveMode === 'llevar' ? combo.priceTakeaway : combo.priceLocal;
                  return (
                    <button
                      key={combo.id}
                      type="button"
                      onClick={() => handleAddCombo(combo)}
                      className="surface-card surface-card-hover rounded-xl p-3 flex flex-col justify-between text-left border-[#D4AF37]/35 active:scale-[0.98]"
                    >
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9A6B12] dark:text-[#F5D77F]">
                        Combo / Promo
                      </span>
                      <p className="text-xs font-semibold leading-tight my-2 line-clamp-2">
                        {combo.name}
                      </p>
                      <span className="text-sm font-bold font-mono tabular-nums text-[#9A6B12] dark:text-[#F5D77F]">
                        {formatUSD(displayPrice)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {filteredProducts.length === 0 && filteredCombos.length === 0 && (
                <div className="surface-card rounded-xl p-10 text-center text-xs text-[#71717A] dark:text-[#A8A398]">
                  No hay productos que coincidan con tu búsqueda.
                </div>
              )}
            </section>

            {/* RIGHT COLUMN: Ticket & Checkout */}
            {renderOrderTicket(false)}
          </div>
        </div>
      )}

      {/* Mobile Floating Total Bar */}
      {posSubTab === 'venta' && (
        <div className="lg:hidden fixed bottom-16 left-3 right-3 z-30">
          <button
            type="button"
            onClick={() => setMobileTicketOpen(true)}
            className="btn-primary w-full py-3 px-4 rounded-xl flex items-center justify-between text-sm font-bold shadow-2xl"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingCart className="w-4 h-4" />
              <span>
                {activeLabel} ({activeItems.reduce((a, b) => a + b.quantity, 0)})
              </span>
            </span>
            <span className="font-mono tabular-nums">{formatUSD(totals.total)}</span>
          </button>
        </div>
      )}

      {/* Mobile Ticket Drawer */}
      {mobileTicketOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/75 flex items-end"
          onClick={() => setMobileTicketOpen(false)}
        >
          <div className="w-full" onClick={(e) => e.stopPropagation()}>
            {renderOrderTicket(true)}
          </div>
        </div>
      )}

      {/* Checkout Modal (4 Big Clear Payment Options + Camera Proof) */}
      {checkoutOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setCheckoutOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Cobrar Orden"
            className="surface-card rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto border border-[#D4AF37]/35"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E5DFD2] dark:border-[#D4AF37]/15 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A6B12] dark:text-[#F5D77F]">
                  {activeLabel}
                </p>
                <h3 className="text-lg font-bold font-display">
                  Total a Cobrar:{' '}
                  <span className="font-mono tabular-nums text-[#9A6B12] dark:text-[#F5D77F]">
                    {formatUSD(totals.total)}
                  </span>
                </h3>
              </div>
              <button type="button" onClick={() => setCheckoutOpen(false)} aria-label="Cerrar cobro">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* 4 Big Payment Method Buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: 'efectivo' as const, label: 'Efectivo', icon: Banknote },
                  { id: 'transferencia' as const, label: 'Transferencia / DeUna', icon: ArrowLeftRight },
                  { id: 'mixto' as const, label: 'Pago Mixto', icon: CreditCard },
                  { id: 'fiado' as const, label: 'Fiado', icon: Users },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = checkoutMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCheckoutMethod(opt.id)}
                      className={`btn-tactile p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                        active
                          ? 'btn-primary'
                          : 'bg-[#F7F6F2] dark:bg-[#0D0D11] border-[#E5DFD2] dark:border-[#D4AF37]/20 text-[#161618] dark:text-[#F6F4EE]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Efectivo */}
              {checkoutMethod === 'efectivo' && (
                <div className="space-y-3 p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#0D0D11] border border-[#E5DFD2] dark:border-[#D4AF37]/15">
                  <label className="block text-xs font-medium">Monto recibido (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    autoFocus
                    value={cashTenderedInput}
                    onChange={(e) => setCashTenderedInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-white dark:bg-[#0A0A0C] font-mono text-xl font-bold text-[#161618] dark:text-[#F5D77F] focus:outline-none focus:border-[#D4AF37]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[totals.total, 5, 10, 20, 50].map((bill, i) => (
                      <button
                        key={`${bill}_${i}`}
                        type="button"
                        onClick={() => setCashTenderedInput(bill.toFixed(2))}
                        className="btn-tactile px-2.5 py-1 rounded-md border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-white dark:bg-[#17171E] text-xs font-mono"
                      >
                        {i === 0 ? 'Exacto' : `$${bill}`}
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#E5DFD2] dark:border-[#D4AF37]/15 text-sm font-semibold">
                    <span>Cambio a devolver</span>
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatUSD(cashChangePreview)}
                    </span>
                  </div>
                </div>
              )}

              {/* Transferencia / DeUna */}
              {(checkoutMethod === 'transferencia' || checkoutMethod === 'mixto') && (
                <div className="space-y-3 p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#0D0D11] border border-[#E5DFD2] dark:border-[#D4AF37]/15">
                  {checkoutMethod === 'mixto' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium mb-1">Efectivo ($)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={totals.total}
                          value={mixedCashInput}
                          onChange={(e) => setMixedCashInput(e.target.value)}
                          placeholder="0.00"
                          className="w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-white dark:bg-[#0A0A0C] font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium mb-1">Transferencia ($)</label>
                        <div className="px-3 py-2 rounded-lg border border-[#D4AF37]/25 bg-[#D4AF37]/10 font-mono text-sm font-semibold text-[#9A6B12] dark:text-[#F5D77F]">
                          {formatUSD(mixedTransferPreview)}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium mb-1">Banco / DeUna</label>
                      <select
                        value={transferBank}
                        onChange={(e) => setTransferBank(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-white dark:bg-[#0A0A0C] text-xs"
                      >
                        {bankOptions.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium mb-1">N° Comprobante (opcional)</label>
                      <input
                        type="text"
                        value={transferRef}
                        onChange={(e) => setTransferRef(e.target.value)}
                        placeholder="Ref. 12345"
                        className="w-full px-2.5 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-white dark:bg-[#0A0A0C] font-mono text-xs"
                      />
                    </div>
                  </div>

                  {/* Camera + Upload Proof Buttons */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-medium">Foto del comprobante (opcional)</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => cameraProofInputRef.current?.click()}
                        className="btn-tactile py-2 px-3 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-xs font-semibold text-[#9A6B12] dark:text-[#F5D77F] inline-flex items-center justify-center gap-1.5"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Tomar Foto</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => galleryProofInputRef.current?.click()}
                        className="btn-tactile py-2 px-3 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-white dark:bg-[#17171E] text-xs font-medium inline-flex items-center justify-center gap-1.5"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Subir Captura</span>
                      </button>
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
                    {transferProofPreview && (
                      <div className="flex items-center gap-2 p-2 rounded-lg border border-[#D4AF37]/30 bg-white dark:bg-[#0A0A0C]">
                        <img
                          src={transferProofPreview}
                          alt="Vista previa comprobante"
                          className="w-12 h-12 rounded object-cover"
                        />
                        <span className="text-[11px] flex-1">Comprobante adjuntado</span>
                        <button
                          type="button"
                          onClick={() => {
                            setTransferProofMediaId('');
                            setTransferProofPreview('');
                          }}
                          className="p-1 text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Fiado */}
              {checkoutMethod === 'fiado' && (
                <div className="space-y-3 p-3.5 rounded-xl bg-[#F7F6F2] dark:bg-[#0D0D11] border border-[#E5DFD2] dark:border-[#D4AF37]/15">
                  <div>
                    <label className="block text-xs font-medium mb-1">Seleccionar cliente existente</label>
                    <select
                      value={selectedCustomerId}
                      onChange={(e) => setSelectedCustomerId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-white dark:bg-[#0A0A0C] text-xs"
                    >
                      <option value="">-- O crear cliente nuevo abajo --</option>
                      {state.customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (Saldo: {formatUSD(c.balance)})
                        </option>
                      ))}
                    </select>
                  </div>
                  {!selectedCustomerId && (
                    <div>
                      <label className="text-xs font-medium mb-1 inline-flex items-center gap-1">
                        <UserPlus className="w-3.5 h-3.5 text-[#D4AF37]" />
                        Nombre del cliente nuevo
                      </label>
                      <input
                        type="text"
                        value={newFiadoCustomerName}
                        onChange={(e) => setNewFiadoCustomerName(e.target.value)}
                        placeholder="Ej. Carlos Pérez"
                        className="w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-white dark:bg-[#0A0A0C] text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleConfirmCheckout()}
                disabled={isProcessingCheckout}
                className="btn-primary w-full py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isProcessingCheckout ? 'Registrando...' : `Confirmar Cobro (${formatUSD(totals.total)})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Table Create / Edit Modal */}
      {tableModalOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setTableModalOpen(false)}
        >
          <form
            onSubmit={handleSaveTable}
            onClick={(e) => e.stopPropagation()}
            className="surface-card rounded-xl max-w-sm w-full p-5 space-y-4 border border-[#D4AF37]/30"
          >
            <div className="flex items-center justify-between border-b border-[#E5DFD2] dark:border-[#D4AF37]/15 pb-3">
              <h3 className="text-base font-semibold font-display">
                {editingTable ? 'Editar Mesa' : 'Nueva Mesa'}
              </h3>
              <button type="button" onClick={() => setTableModalOpen(false)} aria-label="Cerrar">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={tName}
                  onChange={(e) => setTName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Zona</label>
                  <select
                    value={tZoneId}
                    onChange={(e) => setTZoneId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-sm"
                  >
                    {state.zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Personas</label>
                  <input
                    type="number"
                    min="1"
                    value={tCapacity}
                    onChange={(e) => setTCapacity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] font-mono text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTableModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 text-xs"
              >
                Cancelar
              </button>
              <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Zone Manager Modal */}
      {zoneModalOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setZoneModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="surface-card rounded-xl max-w-sm w-full p-5 space-y-4 border border-[#D4AF37]/30"
          >
            <div className="flex items-center justify-between border-b border-[#E5DFD2] dark:border-[#D4AF37]/15 pb-3">
              <h3 className="text-base font-semibold font-display">Gestionar Zonas</h3>
              <button type="button" onClick={() => setZoneModalOpen(false)} aria-label="Cerrar">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {state.zones.map((z) => (
                <div
                  key={z.id}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#F7F6F2] dark:bg-[#0D0D11] border border-[#E5DFD2] dark:border-[#D4AF37]/15 text-xs"
                >
                  <span className="font-medium">{z.name}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteZone(z.id)}
                    className="p-1 text-red-500 hover:text-red-600"
                    aria-label={`Eliminar zona ${z.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddZone} className="flex gap-2">
              <input
                type="text"
                value={newZoneName}
                onChange={(e) => setNewZoneName(e.target.value)}
                placeholder="Nueva zona (Ej. Patio)"
                className="flex-1 px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/20 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-xs"
              />
              <button type="submit" className="btn-primary px-3 py-2 rounded-lg text-xs font-semibold">
                Agregar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Barcode Scanner Modal */}
      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={handleBarcodeDetected}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
