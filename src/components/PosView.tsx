import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  Eye,
  GitMerge,
  History,
  Landmark,
  Layers,
  Minus,
  Plus,
  Printer,
  Scissors,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { useMediaUrl } from '../services/mediaStore';
import type {
  AppState,
  Combo,
  ModuleId,
  Product,
  RestaurantTable,
  ReturnableAction,
  Sale,
  SaleLineItem,
  SaleMode,
  TableStatus,
  TransferVerificationStatus,
} from '../types/domain';
import {
  appendAuditLog,
  applySaleToState,
  computeSaleTotals,
  deleteSaleFromState,
  formatDateTime,
  formatUSD,
  mergeTablesInState,
  moveTableOrderInState,
  resolveBusinessBankNames,
  round2,
  splitTableBillInState,
  updateSaleDetailsInState,
  updateSalePaymentInState,
  voidSaleInState,
} from '../utils/accounting';
import { DataTableShell, type TableColumn } from './DataTableShell';
import { ImagePickerField } from './ImagePickerField';
import type { LightboxPayload } from './MediaLightboxModal';
import { useUiFeedback } from './ToastContext';

interface PosViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenReceipt: (sale: Sale, initialTab?: 'ticket' | 'ride' | 'xml') => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNavigate: (module: ModuleId) => void;
  activeStaffName?: string;
}

type PosTab = 'mesas' | 'llevar' | 'barra' | 'historial';

function ProductThumb({
  mediaId,
  imageUrl,
  alt,
  fallbackText,
  size = 'thumb',
}: {
  mediaId?: string;
  imageUrl?: string;
  alt: string;
  fallbackText: string;
  size?: 'thumb' | 'card';
}) {
  const src = useMediaUrl(mediaId, imageUrl);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isCard = size === 'card';
  const boxClass = isCard ? 'w-full h-36 rounded-md' : 'w-10 h-10 rounded-md shrink-0';

  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt={alt}
        onError={() => setFailedSrc(src)}
        className={`${boxClass} object-contain ${
          isCard ? 'p-2' : 'p-0.5'
        } border border-[#E7E5E4] dark:border-[#27272A] bg-white`}
      />
    );
  }
  return (
    <div
      className={`${boxClass} border border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-center font-semibold ${
        isCard
          ? 'bg-white dark:bg-[#141416] text-2xl text-[#A1A1AA]'
          : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] text-[11px] text-[#52525B] dark:text-[#A1A1AA]'
      }`}
    >
      {fallbackText.slice(0, 2).toUpperCase()}
    </div>
  );
}: {
  mediaId?: string;
  imageUrl?: string;
  alt: string;
  fallbackText: string;
}) {
  const src = useMediaUrl(mediaId, imageUrl);
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        className="w-10 h-10 rounded-md object-cover border border-[#E7E5E4] dark:border-[#27272A] shrink-0 bg-[#FAFAFA] dark:bg-[#0C0C0E]"
      />
    );
  }
  return (
    <div className="w-10 h-10 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-center text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA] shrink-0">
      {fallbackText.slice(0, 2).toUpperCase()}
    </div>
  );
}

function getElapsedText(iso?: string): string {
  if (!iso) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return `${h}h ${m}m`;
}

export function PosView({
  state,
  onUpdateState,
  onOpenReceipt,
  onOpenLightbox,
  onNavigate,
  activeStaffName,
}: PosViewProps) {
  const { showToast, confirm } = useUiFeedback();

  const businessBanks = useMemo(
    () => resolveBusinessBankNames(state),
    [state.config.bankAccounts],
  );

  const [activeTab, setActiveTab] = useState<PosTab>('mesas');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('todas');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(
    () => state.tables[0]?.id || null,
  );

  // Quick takeaway / barra cart
  const [quickCart, setQuickCart] = useState<SaleLineItem[]>([]);
  const [quickDiscount, setQuickDiscount] = useState<string>('0');
  const [quickCustomerId, setQuickCustomerId] = useState<string>('');

  // Catalog search & filter
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('todos');

  // Table & Zone CRUD modals
  const [tableModal, setTableModal] = useState<{
    open: boolean;
    editingId?: string;
    name: string;
    zoneId: string;
    capacity: string;
    status: TableStatus;
    serverName: string;
  } | null>(null);

  const [zonesModalOpen, setZonesModalOpen] = useState(false);
  const [newZoneName, setNewZoneName] = useState('');
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [editingZoneName, setEditingZoneName] = useState('');

  // Split / Move / Merge modals
  const [splitModalTable, setSplitModalTable] = useState<RestaurantTable | null>(null);
  const [splitMode, setSplitMode] = useState<'items' | 'equal'>('items');
  const [splitQtyMap, setSplitQtyMap] = useState<Record<string, number>>({});
  const [splitEqualParts, setSplitEqualParts] = useState('2');

  const [transferActionModal, setTransferActionModal] = useState<{
    kind: 'move' | 'merge';
    sourceTable: RestaurantTable;
    targetId: string;
  } | null>(null);

  // Checkout modal
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutTargetTableId, setCheckoutTargetTableId] = useState<string | null>(null);
  const [checkoutMode, setCheckoutMode] = useState<SaleMode>('local');
  const [payMethodTab, setPayMethodTab] = useState<
    'efectivo' | 'transferencia' | 'mixto' | 'tarjeta' | 'fiado'
  >('efectivo');
  const [cashTendered, setCashTendered] = useState('');
  const [transferPaidInput, setTransferPaidInput] = useState('');
  const [cardPaidInput, setCardPaidInput] = useState('');
  const [fiadoPaidInput, setFiadoPaidInput] = useState('');
  const [bankName, setBankName] = useState(businessBanks[0] || 'Banco Pichincha');
  const [transferRef, setTransferRef] = useState('');
  const [transferHolder, setTransferHolder] = useState('');
  const [transferMediaId, setTransferMediaId] = useState<string | undefined>(undefined);
  const [transferStatus, setTransferStatus] = useState<TransferVerificationStatus>('pendiente');
  const [transferNotes, setTransferNotes] = useState('');
  const [emitSriRide, setEmitSriRide] = useState(true);

  // History filters & post-sale full edit modal
  const [histFilterMethod, setHistFilterMethod] = useState<
    'todos' | 'efectivo' | 'transferencia' | 'tarjeta' | 'fiado'
  >('todos');
  const [histSearch, setHistSearch] = useState('');
  const [editSaleModal, setEditSaleModal] = useState<{
    sale: Sale;
    customerId: string;
    customerName: string;
    customerIdNumber: string;
    mode: SaleMode;
    serverName: string;
    notes: string;
    cashPaid: string;
    transferPaid: string;
    cardPaid: string;
    fiadoAmount: string;
    bankName: string;
    transferRef: string;
    transferHolder: string;
    transferMediaId?: string;
    transferStatus: TransferVerificationStatus;
    transferNotes: string;
  } | null>(null);

  const zones = useMemo(
    () => [...(state.zones || [])].sort((a, b) => a.order - b.order),
    [state.zones],
  );
  const tables = state.tables || [];
  const selectedTable = tables.find((t) => t.id === selectedTableId) || null;
  const activeCash = state.cashSessions.some((s) => s.status === 'abierta');

  const currentPricingMode: SaleMode = activeTab === 'mesas' ? 'local' : 'llevar';

  const activeItems: SaleLineItem[] =
    activeTab === 'mesas' && selectedTable ? selectedTable.items : quickCart;

  const activeDiscountUsd = useMemo(() => {
    if (activeTab === 'mesas' && selectedTable) {
      const raw = selectedTable.discount || 0;
      if (selectedTable.discountType === 'pct') {
        const gross = selectedTable.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
        return round2((gross * Math.min(100, Math.max(0, raw))) / 100);
      }
      return round2(raw);
    }
    return round2(Math.max(0, Number(quickDiscount) || 0));
  }, [activeTab, selectedTable, quickDiscount]);

  const activeTotals = useMemo(
    () => computeSaleTotals(activeItems, activeDiscountUsd),
    [activeItems, activeDiscountUsd],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (!p.active) return false;
      if (catFilter !== 'todos' && catFilter !== 'combos' && p.category !== catFilter) return false;
      if (catFilter === 'combos') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [state.products, search, catFilter]);

  const filteredCombos = useMemo(() => {
    if (catFilter !== 'todos' && catFilter !== 'combos') return [];
    const q = search.trim().toLowerCase();
    return state.combos.filter((c) => {
      if (!c.active) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q);
    });
  }, [state.combos, search, catFilter]);

  const updateCurrentOrderItems = (updater: (prev: SaleLineItem[]) => SaleLineItem[]) => {
    if (activeTab === 'mesas') {
      if (!selectedTable) {
        showToast('Selecciona o crea una mesa primero', 'warning');
        return;
      }
      onUpdateState((prev) => ({
        ...prev,
        tables: (prev.tables || []).map((t) => {
          if (t.id !== selectedTable.id) return t;
          const nextItems = updater(t.items);
          return {
            ...t,
            items: nextItems,
            status:
              nextItems.length === 0
                ? 'libre'
                : t.status === 'libre' || t.status === 'reservada'
                  ? 'ocupada'
                  : t.status,
            openedAt: t.openedAt || (nextItems.length > 0 ? new Date().toISOString() : undefined),
            serverName:
              t.serverName || (nextItems.length > 0 && activeStaffName ? activeStaffName : t.serverName),
          };
        }),
      }));
    } else {
      setQuickCart((prev) => updater(prev));
    }
  };

  const handleAddProduct = (product: Product, presId?: string) => {
    const pres =
      product.presentations.find((pr) => pr.id === presId) || product.presentations[0];
    const units = pres?.units || 1;
    const basePrice =
      currentPricingMode === 'local'
        ? pres?.priceLocal ?? round2(product.priceLocal * units)
        : pres?.priceTakeaway ?? round2(product.priceTakeaway * units);

    updateCurrentOrderItems((prev) => {
      const existing = prev.find(
        (li) =>
          li.kind === 'product' &&
          li.refId === product.id &&
          li.presentationLabel === (pres?.label || 'Unidad') &&
          !li.note,
      );
      if (existing) {
        return prev.map((li) =>
          li.id === existing.id ? { ...li, quantity: li.quantity + 1 } : li,
        );
      }
      const cont = state.containers.find((c) => c.id === product.containerTypeId);
      return [
        ...prev,
        {
          id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'product',
          refId: product.id,
          name: product.name,
          category: product.category,
          presentationLabel: pres?.label || 'Unidad',
          unitsPerItem: units,
          quantity: 1,
          unitPrice: basePrice,
          unitCost: product.unitCost,
          taxRate: product.taxRate,
          isReturnable: product.isReturnable,
          containerTypeId: product.containerTypeId,
          containerAction: product.isReturnable ? 'trajo_vacio' : 'none',
          containerQty: product.isReturnable ? units : 0,
          containerDepositUnit: cont?.depositValue || 0,
        },
      ];
    });
  };

  const handleAddCombo = (combo: Combo) => {
    const price = currentPricingMode === 'local' ? combo.priceLocal : combo.priceTakeaway;
    const comboCost = round2(
      combo.items.reduce((acc, ci) => {
        const p = state.products.find((pr) => pr.id === ci.productId);
        return acc + (p ? p.unitCost * ci.units : 0);
      }, 0),
    );
    updateCurrentOrderItems((prev) => {
      const existing = prev.find((li) => li.kind === 'combo' && li.refId === combo.id && !li.note);
      if (existing) {
        return prev.map((li) =>
          li.id === existing.id ? { ...li, quantity: li.quantity + 1 } : li,
        );
      }
      return [
        ...prev,
        {
          id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'combo',
          refId: combo.id,
          name: combo.name,
          category: 'combo',
          presentationLabel: 'Combo',
          unitsPerItem: 1,
          quantity: 1,
          unitPrice: price,
          unitCost: comboCost,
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

  const handleUpdateQty = (lineId: string, nextQty: number) => {
    if (nextQty <= 0) {
      updateCurrentOrderItems((prev) => prev.filter((li) => li.id !== lineId));
      return;
    }
    updateCurrentOrderItems((prev) =>
      prev.map((li) =>
        li.id === lineId
          ? {
              ...li,
              quantity: nextQty,
              containerQty: li.isReturnable ? li.unitsPerItem * nextQty : 0,
            }
          : li,
      ),
    );
  };

  const handleUpdateLineNote = (lineId: string, note: string) => {
    updateCurrentOrderItems((prev) =>
      prev.map((li) => (li.id === lineId ? { ...li, note } : li)),
    );
  };

  const handleUpdateContainerAction = (lineId: string, action: ReturnableAction) => {
    updateCurrentOrderItems((prev) =>
      prev.map((li) => (li.id === lineId ? { ...li, containerAction: action } : li)),
    );
  };

  const handleSaveTableModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableModal || !tableModal.name.trim()) return;
    const cap = Math.max(1, parseInt(tableModal.capacity, 10) || 4);

    if (tableModal.editingId) {
      onUpdateState((prev) =>
        appendAuditLog(
          {
            ...prev,
            tables: (prev.tables || []).map((t) =>
              t.id === tableModal.editingId
                ? {
                    ...t,
                    name: tableModal.name.trim().toUpperCase(),
                    zoneId: tableModal.zoneId,
                    capacity: cap,
                    status: tableModal.status,
                    serverName: tableModal.serverName.trim() || undefined,
                  }
                : t,
            ),
          },
          {
            action: 'editar',
            entity: 'Mesa',
            detail: `Editada mesa ${tableModal.name.trim().toUpperCase()}`,
          },
        ),
      );
      showToast('Mesa actualizada');
    } else {
      const id = `tbl_${Date.now()}`;
      const newTable: RestaurantTable = {
        id,
        name: tableModal.name.trim().toUpperCase(),
        zoneId: tableModal.zoneId || zones[0]?.id || 'zone_salon',
        capacity: cap,
        status: tableModal.status,
        customerId: '',
        serverName: tableModal.serverName.trim() || undefined,
        items: [],
        notes: '',
      };
      onUpdateState((prev) =>
        appendAuditLog(
          { ...prev, tables: [...(prev.tables || []), newTable] },
          { action: 'crear', entity: 'Mesa', detail: `Creada mesa ${newTable.name}` },
        ),
      );
      setSelectedTableId(id);
      showToast('Mesa creada');
    }
    setTableModal(null);
  };

  const handleDeleteTable = async (tbl: RestaurantTable) => {
    const ok = await confirm({
      title: `Eliminar ${tbl.name}`,
      message:
        tbl.items.length > 0
          ? `${tbl.name} tiene ${tbl.items.length} producto(s) sin cobrar (${formatUSD(
              computeSaleTotals(tbl.items).total,
            )}). ¿Deseas eliminarla igualmente?`
          : `¿Seguro que deseas eliminar ${tbl.name} de tu salón?`,
      confirmLabel: 'Eliminar mesa',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) =>
      appendAuditLog(
        { ...prev, tables: (prev.tables || []).filter((t) => t.id !== tbl.id) },
        { action: 'eliminar', entity: 'Mesa', detail: `Eliminada mesa ${tbl.name}` },
      ),
    );
    if (selectedTableId === tbl.id) {
      setSelectedTableId(tables.find((t) => t.id !== tbl.id)?.id || null);
    }
    showToast(`${tbl.name} eliminada`);
  };

  const openCheckoutModal = () => {
    if (activeItems.length === 0) {
      showToast('Agrega al menos un producto para cobrar', 'warning');
      return;
    }
    const grandTotal = round2(activeTotals.total + activeTotals.containerDepositTotal);
    setCheckoutTargetTableId(activeTab === 'mesas' && selectedTable ? selectedTable.id : null);
    setCheckoutMode(activeTab === 'mesas' ? 'local' : 'llevar');
    setPayMethodTab('efectivo');
    setCashTendered(grandTotal.toFixed(2));
    setTransferPaidInput('0');
    setCardPaidInput('0');
    setFiadoPaidInput('0');
    setBankName(businessBanks[0] || 'Banco Pichincha');
    setTransferRef('');
    setTransferHolder('');
    setTransferMediaId(undefined);
    setTransferStatus('pendiente');
    setTransferNotes('');
    setCheckoutOpen(true);
  };

  const handleSelectPayTab = (tab: typeof payMethodTab) => {
    const grandTotal = round2(activeTotals.total + activeTotals.containerDepositTotal);
    setPayMethodTab(tab);
    if (tab === 'efectivo') {
      setCashTendered(grandTotal.toFixed(2));
      setTransferPaidInput('0');
      setCardPaidInput('0');
      setFiadoPaidInput('0');
    } else if (tab === 'transferencia') {
      setCashTendered('0');
      setTransferPaidInput(grandTotal.toFixed(2));
      setCardPaidInput('0');
      setFiadoPaidInput('0');
    } else if (tab === 'tarjeta') {
      setCashTendered('0');
      setTransferPaidInput('0');
      setCardPaidInput(grandTotal.toFixed(2));
      setFiadoPaidInput('0');
    } else if (tab === 'fiado') {
      setCashTendered('0');
      setTransferPaidInput('0');
      setCardPaidInput('0');
      setFiadoPaidInput(activeTotals.total.toFixed(2));
    } else if (tab === 'mixto') {
      const half = round2(grandTotal / 2);
      setCashTendered(half.toFixed(2));
      setTransferPaidInput(round2(grandTotal - half).toFixed(2));
      setCardPaidInput('0');
      setFiadoPaidInput('0');
    }
  };

  const handleCompleteSale = (e: React.FormEvent) => {
    e.preventDefault();
    const grandTotal = round2(activeTotals.total + activeTotals.containerDepositTotal);
    const tenderCash = round2(Math.max(0, Number(cashTendered) || 0));
    const tPaid = round2(Math.max(0, Number(transferPaidInput) || 0));
    const cPaid = round2(Math.max(0, Number(cardPaidInput) || 0));
    const fPaid = round2(Math.max(0, Number(fiadoPaidInput) || 0));

    const sumPaid = round2(tenderCash + tPaid + cPaid + fPaid);
    if (sumPaid + 0.01 < grandTotal) {
      showToast(
        'Monto insuficiente',
        'error',
        `Faltan ${formatUSD(round2(grandTotal - sumPaid))} para completar ${formatUSD(grandTotal)}.`,
      );
      return;
    }

    const activeCustomerId =
      checkoutTargetTableId && selectedTable?.customerId
        ? selectedTable.customerId
        : quickCustomerId;
    const customer = state.customers.find((c) => c.id === activeCustomerId);

    if (fPaid > 0 && !customer) {
      showToast('Selecciona un cliente registrado para ventas fiadas', 'warning');
      return;
    }

    const nonCash = round2(tPaid + cPaid + fPaid);
    const neededCash = round2(Math.max(0, grandTotal - nonCash));
    const actualCashApplied = Math.min(tenderCash, neededCash);
    const changeGiven = round2(Math.max(0, tenderCash - actualCashApplied));
    const netProductCash = round2(
      Math.max(0, actualCashApplied - activeTotals.containerDepositTotal),
    );

    const saleId = `sale_${Date.now()}`;
    let createdSale: Sale | null = null;

    onUpdateState((prev) => {
      const { nextState, sale } = applySaleToState(prev, {
        saleId,
        createdAt: new Date().toISOString(),
        mode: checkoutMode,
        tableId: checkoutTargetTableId || undefined,
        serverName: checkoutTargetTableId
          ? selectedTable?.serverName || activeStaffName
          : activeStaffName,
        tabLabel: checkoutTargetTableId
          ? selectedTable?.name || 'Mesa'
          : activeTab === 'barra'
            ? 'Barra rápida'
            : 'Para llevar',
        customerId: customer?.id || '',
        customerName: customer?.name || 'Consumidor Final',
        customerIdType: customer?.idType || 'consumidor_final',
        customerIdNumber: customer?.idNumber || '9999999999999',
        customerEmail: customer?.email || '',
        customerPhone: customer?.phone || '',
        customerAddress: customer?.address || '',
        items: activeItems,
        discount: activeDiscountUsd,
        cashPaid: netProductCash,
        transferPaid: tPaid,
        cardPaid: cPaid,
        fiadoAmount: fPaid,
        changeGiven,
        bankName: tPaid > 0 ? bankName : undefined,
        transferRef: tPaid > 0 ? transferRef.trim() : undefined,
        transferHolder: tPaid > 0 ? transferHolder.trim() : undefined,
        transferMediaId: tPaid > 0 ? transferMediaId : undefined,
        transferStatus: tPaid > 0 ? transferStatus : undefined,
        transferNotes: tPaid > 0 ? transferNotes.trim() : undefined,
        depositMethod: actualCashApplied > 0 ? 'efectivo' : 'transferencia',
        generateElectronicInvoice: emitSriRide,
      });
      createdSale = sale;
      return nextState;
    });

    if (!checkoutTargetTableId) {
      setQuickCart([]);
      setQuickDiscount('0');
    }
    setCheckoutOpen(false);
    showToast('Venta cobrada correctamente', 'success', `Total ${formatUSD(activeTotals.total)}`);

    if (createdSale && emitSriRide) {
      onOpenReceipt(createdSale, 'ticket');
    }
  };

  const handleSaveEditedSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSaleModal) return;
    const cashPaid = round2(Math.max(0, Number(editSaleModal.cashPaid) || 0));
    const transferPaid = round2(Math.max(0, Number(editSaleModal.transferPaid) || 0));
    const cardPaid = round2(Math.max(0, Number(editSaleModal.cardPaid) || 0));
    const fiadoAmount = round2(Math.max(0, Number(editSaleModal.fiadoAmount) || 0));

    onUpdateState((prev) =>
      updateSaleDetailsInState(prev, editSaleModal.sale.id, {
        customerId: editSaleModal.customerId,
        customerName: editSaleModal.customerName.trim() || 'Consumidor Final',
        customerIdNumber: editSaleModal.customerIdNumber.trim(),
        mode: editSaleModal.mode,
        serverName: editSaleModal.serverName.trim(),
        notes: editSaleModal.notes.trim(),
        cashPaid,
        transferPaid,
        cardPaid,
        fiadoAmount,
        bankName: editSaleModal.bankName,
        transferRef: editSaleModal.transferRef.trim(),
        transferHolder: editSaleModal.transferHolder.trim(),
        transferMediaId: editSaleModal.transferMediaId,
        transferStatus: editSaleModal.transferStatus,
        transferNotes: editSaleModal.transferNotes.trim(),
      }),
    );
    setEditSaleModal(null);
    showToast('Venta, cliente y comprobante actualizados');
  };

  const handleVoidSale = async (sale: Sale) => {
    const ok = await confirm({
      title: `Anular ${sale.invoiceSequential}`,
      message: `Se revertirá el inventario, saldo de caja y fiado de ${sale.customerName}. La venta quedará marcada como Anulada.`,
      confirmLabel: 'Anular venta',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => voidSaleInState(prev, sale.id, 'Anulada por administrador'));
    showToast('Venta anulada y stock restaurado');
  };

  const handleDeleteSale = async (sale: Sale) => {
    const ok = await confirm({
      title: `Eliminar definitivamente ${sale.invoiceSequential}`,
      message:
        'Se eliminará esta venta del historial y se revertirá su impacto en inventario, caja y cuenta por cobrar.',
      confirmLabel: 'Eliminar venta',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => deleteSaleFromState(prev, sale.id, true));
    showToast('Venta eliminada permanentemente');
  };

  const visibleTables = useMemo(() => {
    return tables.filter((t) => selectedZoneId === 'todas' || t.zoneId === selectedZoneId);
  }, [tables, selectedZoneId]);

  const filteredSales = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return state.sales.filter((s) => {
      if (histFilterMethod === 'efectivo' && s.cashPaid <= 0) return false;
      if (histFilterMethod === 'transferencia' && s.transferPaid <= 0) return false;
      if (histFilterMethod === 'tarjeta' && s.cardPaid <= 0) return false;
      if (histFilterMethod === 'fiado' && s.fiadoAmount <= 0) return false;
      if (!q) return true;
      return (
        s.customerName.toLowerCase().includes(q) ||
        s.tabLabel.toLowerCase().includes(q) ||
        s.invoiceSequential.toLowerCase().includes(q) ||
        (s.transferRef || '').toLowerCase().includes(q)
      );
    });
  }, [state.sales, histFilterMethod, histSearch]);

  const historyColumns: TableColumn<Sale>[] = [
    {
      key: 'seq',
      header: 'Comprobante',
      sortValue: (s) => s.createdAt,
      render: (sale) => (
        <div className={sale.status === 'anulada' ? 'opacity-50 line-through' : ''}>
          <p className="font-mono font-medium text-[#18181B] dark:text-[#FAFAFA]">
            {sale.invoiceSequential}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            {formatDateTime(sale.createdAt)}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Origen / Cliente',
      sortValue: (s) => s.customerName,
      render: (sale) => (
        <div className={sale.status === 'anulada' ? 'opacity-50 line-through' : ''}>
          <p className="font-medium text-[#18181B] dark:text-[#FAFAFA]">
            {sale.tabLabel} · {sale.customerName}
          </p>
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
            {sale.items.length} ítem(s) · {sale.mode === 'local' ? 'Consumo local' : 'Para llevar'}
            {sale.serverName ? ` · Mesero: ${sale.serverName}` : ''}
          </p>
          {sale.notes && (
            <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] truncate max-w-[260px]">
              Nota: {sale.notes}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'payment',
      header: 'Desglose de Pago',
      render: (sale) => (
        <div className="space-y-0.5 text-[11px]">
          <div className="flex flex-wrap gap-x-2 gap-y-0.5 font-mono">
            {sale.cashPaid > 0 && (
              <span className="text-emerald-700 dark:text-emerald-400">
                Ef {formatUSD(sale.cashPaid)}
              </span>
            )}
            {sale.transferPaid > 0 && (
              <span className="text-sky-700 dark:text-sky-400">
                Tr {formatUSD(sale.transferPaid)}
                {sale.bankName ? ` · ${sale.bankName}` : ''}
              </span>
            )}
            {sale.cardPaid > 0 && (
              <span className="text-[#52525B] dark:text-[#A1A1AA]">
                Tj {formatUSD(sale.cardPaid)}
              </span>
            )}
            {sale.fiadoAmount > 0 && (
              <span className="text-[#9A3412] dark:text-[#D97706]">
                Fiado {formatUSD(sale.fiadoAmount)}
              </span>
            )}
          </div>
          {sale.transferRef && (
            <p className="text-[10px] text-[#71717A] font-mono">
              Ref: {sale.transferRef} · {sale.transferStatus || 'pendiente'}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (s) => s.total,
      render: (sale) => (
        <span
          className={`font-mono font-semibold tabular-nums ${
            sale.status === 'anulada'
              ? 'opacity-50 line-through text-[#71717A]'
              : 'text-[#18181B] dark:text-[#FAFAFA]'
          }`}
        >
          {formatUSD(sale.total)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      align: 'right',
      render: (sale) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          {sale.transferMediaId && (
            <button
              type="button"
              onClick={() =>
                onOpenLightbox({
                  title: `Comprobante ${sale.invoiceSequential}`,
                  subtitle: `${sale.bankName || 'Transferencia'} · Ref: ${sale.transferRef || 'S/N'} · ${formatUSD(sale.transferPaid)}`,
                  mediaId: sale.transferMediaId,
                  canVerify: true,
                  isVerified: sale.transferStatus === 'verificado',
                  onToggleVerify: () =>
                    onUpdateState((prev) =>
                      updateSalePaymentInState(prev, sale.id, {
                        cashPaid: sale.cashPaid,
                        transferPaid: sale.transferPaid,
                        cardPaid: sale.cardPaid,
                        fiadoAmount: sale.fiadoAmount,
                        bankName: sale.bankName,
                        transferRef: sale.transferRef,
                        transferHolder: sale.transferHolder,
                        transferMediaId: sale.transferMediaId,
                        transferStatus:
                          sale.transferStatus === 'verificado' ? 'pendiente' : 'verificado',
                        transferNotes: sale.transferNotes,
                      }),
                    ),
                })
              }
              aria-label={`Ver comprobante de ${sale.invoiceSequential}`}
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-sky-700 dark:text-sky-400 hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenReceipt(sale, 'ticket')}
            aria-label={`Imprimir ticket ${sale.invoiceSequential}`}
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          {sale.status === 'completada' && (
            <button
              type="button"
              onClick={() =>
                setEditSaleModal({
                  sale,
                  customerId: sale.customerId || '',
                  customerName: sale.customerName || 'Consumidor Final',
                  customerIdNumber: sale.customerIdNumber || '',
                  mode: sale.mode,
                  serverName: sale.serverName || '',
                  notes: sale.notes || '',
                  cashPaid: String(sale.cashPaid),
                  transferPaid: String(sale.transferPaid),
                  cardPaid: String(sale.cardPaid),
                  fiadoAmount: String(sale.fiadoAmount),
                  bankName: sale.bankName || businessBanks[0] || 'Banco Pichincha',
                  transferRef: sale.transferRef || '',
                  transferHolder: sale.transferHolder || '',
                  transferMediaId: sale.transferMediaId,
                  transferStatus: sale.transferStatus || 'pendiente',
                  transferNotes: sale.transferNotes || '',
                })
              }
              aria-label={`Editar venta ${sale.invoiceSequential}`}
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}
          {sale.status === 'completada' && (
            <button
              type="button"
              onClick={() => handleVoidSale(sale)}
              aria-label={`Anular ${sale.invoiceSequential}`}
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-[#9A3412] dark:text-[#D97706] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleDeleteSale(sale)}
            aria-label={`Eliminar venta ${sale.invoiceSequential}`}
            className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const renderCatalogPanel = () => (
    <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar producto, marca o SKU..."
            className="w-full pl-8 pr-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setCatFilter('todos')}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
              catFilter === 'todos'
                ? 'bg-[#9A3412] text-white'
                : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
            }`}
          >
            Todos
          </button>
          {(state.categories || []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCatFilter(c.id)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
                catFilter === c.id
                  ? 'bg-[#9A3412] text-white'
                  : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              {c.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCatFilter('combos')}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
              catFilter === 'combos'
                ? 'bg-[#9A3412] text-white'
                : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
            }`}
          >
            Combos ({state.combos.length})
          </button>
        </div>
      </div>

      {/* Combos Row */}
      {filteredCombos.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#9A3412] dark:text-[#D97706] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Combos y Promociones</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {filteredCombos.map((combo) => {
              const price = currentPricingMode === 'local' ? combo.priceLocal : combo.priceTakeaway;
              return (
                <button
                  key={combo.id}
                  type="button"
                  onClick={() => handleAddCombo(combo)}
                  className="text-left p-2.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] hover:border-[#9A3412] transition-colors flex items-center gap-2.5"
                >
                  <ProductThumb
                    mediaId={combo.mediaId}
                    imageUrl={combo.imageUrl}
                    alt={combo.name}
                    fallbackText={combo.name}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] truncate">
                      {combo.name}
                    </p>
                    <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate">
                      {combo.items
                        .map((ci) => {
                          const p = state.products.find((pr) => pr.id === ci.productId);
                          return `${ci.units}x ${p?.name || 'Producto'}`;
                        })
                        .join(' + ')}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#9A3412] dark:text-[#D97706] shrink-0">
                    {formatUSD(price)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Products Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[520px] overflow-y-auto pr-1">
        {filteredProducts.map((product) => {
          const unitPrice =
            currentPricingMode === 'local' ? product.priceLocal : product.priceTakeaway;
          const lowStock = product.stockUnits <= product.minStockUnits;
          return (
            <div
              key={product.id}
              className="p-3 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] hover:border-[#9A3412]/70 transition-colors flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start gap-2.5">
                <ProductThumb
                  mediaId={product.mediaId}
                  imageUrl={product.imageUrl}
                  alt={product.name}
                  fallbackText={product.name}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] leading-tight">
                    {product.name}
                  </p>
                  <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate">
                    {product.brand || 'Sin marca'}
                  </p>
                  <div className="flex items-center gap-2 mt-1 text-[11px]">
                    <span className="font-mono tabular-nums font-semibold text-[#9A3412] dark:text-[#D97706]">
                      {formatUSD(unitPrice)}
                    </span>
                    <span className="text-[#71717A]">·</span>
                    <span
                      className={`font-mono tabular-nums ${
                        lowStock
                          ? 'text-red-700 dark:text-red-400 font-medium'
                          : 'text-[#71717A] dark:text-[#A1A1AA]'
                      }`}
                    >
                      Stock: {product.stockUnits}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {product.presentations.map((pr) => {
                  const prPrice =
                    currentPricingMode === 'local'
                      ? pr.priceLocal ?? round2(product.priceLocal * pr.units)
                      : pr.priceTakeaway ?? round2(product.priceTakeaway * pr.units);
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => handleAddProduct(product, pr.id)}
                      className="flex-1 min-w-[70px] px-2 py-1.5 rounded-md bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#9A3412] hover:text-white hover:border-[#9A3412] text-[11px] font-medium transition-colors flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>
                        {pr.label} ({formatUSD(prPrice)})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderOrderTicketPanel = () => {
    const isTable = activeTab === 'mesas';
    const grandTotal = round2(activeTotals.total + activeTotals.containerDepositTotal);

    return (
      <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-4 flex flex-col gap-3 sticky top-18">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E7E5E4] dark:border-[#27272A]">
          <div>
            <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
              {isTable
                ? selectedTable
                  ? selectedTable.name
                  : 'Selecciona una mesa'
                : activeTab === 'barra'
                  ? 'Venta Barra Rápida'
                  : 'Venta Para Llevar'}
            </h3>
            {isTable && selectedTable && (
              <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                {zones.find((z) => z.id === selectedTable.zoneId)?.name || 'Salón'} ·{' '}
                {selectedTable.serverName ? `Mesero: ${selectedTable.serverName}` : 'Sin mesero'}
                {selectedTable.openedAt ? ` · ${getElapsedText(selectedTable.openedAt)}` : ''}
              </p>
            )}
          </div>
          {isTable && selectedTable && (
            <select
              value={selectedTable.status}
              onChange={(e) =>
                onUpdateState((prev) => ({
                  ...prev,
                  tables: (prev.tables || []).map((t) =>
                    t.id === selectedTable.id
                      ? { ...t, status: e.target.value as TableStatus }
                      : t,
                  ),
                }))
              }
              aria-label="Estado de mesa"
              className="px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs font-medium"
            >
              <option value="libre">Libre</option>
              <option value="ocupada">Ocupada</option>
              <option value="por_cobrar">Por cobrar</option>
              <option value="reservada">Reservada</option>
            </select>
          )}
        </div>

        {/* Customer & Server assignment */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            value={isTable ? selectedTable?.customerId || '' : quickCustomerId}
            onChange={(e) => {
              if (isTable && selectedTable) {
                const val = e.target.value;
                onUpdateState((prev) => ({
                  ...prev,
                  tables: (prev.tables || []).map((t) =>
                    t.id === selectedTable.id ? { ...t, customerId: val } : t,
                  ),
                }));
              } else {
                setQuickCustomerId(e.target.value);
              }
            }}
            aria-label="Cliente"
            className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
          >
            <option value="">Consumidor Final</option>
            {state.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.idNumber})
              </option>
            ))}
          </select>

          {isTable && selectedTable && (
            <input
              type="text"
              value={selectedTable.serverName || ''}
              onChange={(e) => {
                const val = e.target.value;
                onUpdateState((prev) => ({
                  ...prev,
                  tables: (prev.tables || []).map((t) =>
                    t.id === selectedTable.id ? { ...t, serverName: val } : t,
                  ),
                }));
              }}
              placeholder="Mesero / Atiende..."
              list="servers-datalist"
              className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
            />
          )}
          <datalist id="servers-datalist">
            {(state.employees || [])
              .filter((emp) => emp.status === 'activo')
              .map((emp) => (
                <option key={emp.id} value={emp.fullName} />
              ))}
          </datalist>
        </div>

        {/* Table Quick Tools (Split / Move / Merge / To Takeaway) */}
        {isTable && selectedTable && selectedTable.items.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSplitModalTable(selectedTable);
                setSplitMode('items');
                setSplitQtyMap({});
              }}
              className="px-2.5 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-[11px] font-medium inline-flex items-center gap-1"
            >
              <Scissors className="w-3 h-3" />
              <span>Dividir</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const free = tables.find((t) => t.id !== selectedTable.id && t.items.length === 0);
                setTransferActionModal({
                  kind: 'move',
                  sourceTable: selectedTable,
                  targetId: free?.id || '',
                });
              }}
              className="px-2.5 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-[11px] font-medium inline-flex items-center gap-1"
            >
              <ArrowRightLeft className="w-3 h-3" />
              <span>Mover</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const other = tables.find((t) => t.id !== selectedTable.id);
                setTransferActionModal({
                  kind: 'merge',
                  sourceTable: selectedTable,
                  targetId: other?.id || '',
                });
              }}
              className="px-2.5 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-[11px] font-medium inline-flex items-center gap-1"
            >
              <GitMerge className="w-3 h-3" />
              <span>Unir</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickCart(selectedTable.items);
                onUpdateState((prev) => ({
                  ...prev,
                  tables: (prev.tables || []).map((t) =>
                    t.id === selectedTable.id
                      ? { ...t, status: 'libre', items: [], openedAt: undefined, notes: '' }
                      : t,
                  ),
                }));
                setActiveTab('llevar');
                showToast('Pedido pasado a Para Llevar');
              }}
              className="px-2.5 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-[11px] font-medium inline-flex items-center gap-1"
            >
              <ShoppingBag className="w-3 h-3" />
              <span>A Llevar</span>
            </button>
          </div>
        )}

        {/* Order Lines */}
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {activeItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Agrega cervezas, licores o combos desde el catálogo
            </div>
          ) : (
            activeItems.map((item) => (
              <div
                key={item.id}
                className="p-2.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] truncate">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                      {item.presentationLabel} · {formatUSD(item.unitPrice)} c/u
                    </p>
                  </div>
                  <p className="text-xs font-mono font-semibold tabular-nums shrink-0">
                    {formatUSD(item.unitPrice * item.quantity)}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-md p-0.5">
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(item.id, item.quantity - 1)}
                      aria-label="Restar cantidad"
                      className="p-1 hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] rounded"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) =>
                        handleUpdateQty(item.id, Math.max(0, parseInt(e.target.value, 10) || 0))
                      }
                      aria-label={`Cantidad de ${item.name}`}
                      className="w-9 text-center font-mono tabular-nums text-xs bg-transparent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(item.id, item.quantity + 1)}
                      aria-label="Sumar cantidad"
                      className="p-1 hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] rounded"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={item.note || ''}
                    onChange={(e) => handleUpdateLineNote(item.id, e.target.value)}
                    placeholder="Nota (sin hielo...)"
                    className="flex-1 min-w-0 px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-[11px] focus:outline-none focus:border-[#9A3412]"
                  />

                  <button
                    type="button"
                    onClick={() => handleUpdateQty(item.id, 0)}
                    aria-label={`Quitar ${item.name}`}
                    className="p-1 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {item.isReturnable && (
                  <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                    <span className="text-[#71717A]">Envase ({item.containerQty}):</span>
                    <select
                      value={item.containerAction}
                      onChange={(e) =>
                        handleUpdateContainerAction(item.id, e.target.value as ReturnableAction)
                      }
                      className="px-2 py-0.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-[11px]"
                    >
                      <option value="trajo_vacio">Trajo envase vacío</option>
                      <option value="dejo_deposito">
                        Dejó depósito ({formatUSD(item.containerDepositUnit)} c/u)
                      </option>
                      <option value="prestado">Envase prestado (fiado)</option>
                    </select>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Discount & Totals */}
        <div className="pt-2 border-t border-[#E7E5E4] dark:border-[#27272A] space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#71717A]">Descuento</span>
            <div className="flex items-center gap-1">
              {isTable && selectedTable ? (
                <>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={selectedTable.discount ?? 0}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      onUpdateState((prev) => ({
                        ...prev,
                        tables: (prev.tables || []).map((t) =>
                          t.id === selectedTable.id ? { ...t, discount: val } : t,
                        ),
                      }));
                    }}
                    className="w-20 px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-right text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateState((prev) => ({
                        ...prev,
                        tables: (prev.tables || []).map((t) =>
                          t.id === selectedTable.id
                            ? { ...t, discountType: t.discountType === 'pct' ? 'usd' : 'pct' }
                            : t,
                        ),
                      }))
                    }
                    className="px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] font-mono text-xs"
                  >
                    {selectedTable.discountType === 'pct' ? '%' : '$'}
                  </button>
                </>
              ) : (
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={quickDiscount}
                  onChange={(e) => setQuickDiscount(e.target.value)}
                  className="w-24 px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-right text-xs"
                />
              )}
            </div>
          </div>

          <div className="flex justify-between text-[#71717A]">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatUSD(activeTotals.subtotal)}</span>
          </div>
          {activeTotals.taxTotal > 0 && (
            <div className="flex justify-between text-[#71717A]">
              <span>IVA</span>
              <span className="font-mono tabular-nums">{formatUSD(activeTotals.taxTotal)}</span>
            </div>
          )}
          {activeTotals.containerDepositTotal > 0 && (
            <div className="flex justify-between text-[#9A3412] dark:text-[#D97706]">
              <span>Depósito envases (custodia)</span>
              <span className="font-mono tabular-nums">
                {formatUSD(activeTotals.containerDepositTotal)}
              </span>
            </div>
          )}
          <div className="flex justify-between text-base font-semibold pt-1 border-t border-[#E7E5E4] dark:border-[#27272A]">
            <span>Total a Cobrar</span>
            <span className="font-mono tabular-nums text-[#9A3412] dark:text-[#D97706]">
              {formatUSD(grandTotal)}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={activeItems.length === 0}
          onClick={openCheckoutModal}
          className="w-full py-2.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] dark:bg-[#B45309] dark:hover:bg-[#9A3412] disabled:opacity-40 text-white text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Cobrar {formatUSD(grandTotal)}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
            Mesas y Punto de Venta
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            {activeCash
              ? 'Caja abierta · Registra consumos por mesa, para llevar o barra rápida'
              : 'Caja cerrada · Puedes tomar pedidos y abrir turno en Control de Caja'}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-md">
          {(
            [
              { id: 'mesas', label: 'Mesas / Salón', icon: UtensilsCrossed },
              { id: 'llevar', label: 'Para llevar', icon: ShoppingBag },
              { id: 'barra', label: 'Barra rápida', icon: Sparkles },
              { id: 'historial', label: `Historial (${state.sales.length})`, icon: History },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#9A3412] text-white'
                    : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#FAFAFA]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!activeCash && activeTab !== 'historial' && (
        <div className="p-3.5 rounded-lg bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#52525B] dark:text-[#A1A1AA]">
            La caja está cerrada. Abre tu turno para llevar arqueo exacto de efectivo y transferencias.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('cash')}
            className="px-3 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white font-medium"
          >
            Ir a Abrir Caja
          </button>
        </div>
      )}

      {/* TAB 1: MESAS / SALÓN */}
      {activeTab === 'mesas' && (
        <div className="space-y-4">
          {/* Zone Tabs & Floor Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedZoneId('todas')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  selectedZoneId === 'todas'
                    ? 'bg-[#9A3412] text-white'
                    : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
                }`}
              >
                Todas ({tables.length})
              </button>
              {zones.map((z) => {
                const count = tables.filter((t) => t.zoneId === z.id).length;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => setSelectedZoneId(z.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                      selectedZoneId === z.id
                        ? 'bg-[#9A3412] text-white'
                        : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {z.name} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZonesModalOpen(true)}
                className="px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Zonas</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setTableModal({
                    open: true,
                    name: `MESA ${tables.length + 1}`,
                    zoneId: selectedZoneId !== 'todas' ? selectedZoneId : zones[0]?.id || 'zone_salon',
                    capacity: '4',
                    status: 'libre',
                    serverName: '',
                  })
                }
                className="px-3.5 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva Mesa</span>
              </button>
            </div>
          </div>

          {/* Floor Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {visibleTables.map((tbl) => {
              const isSelected = tbl.id === selectedTableId;
              const tTotal = computeSaleTotals(tbl.items).total;
              const statusMeta: Record<TableStatus, { label: string; textCls: string }> = {
                libre: { label: 'Libre', textCls: 'text-emerald-700 dark:text-emerald-400' },
                ocupada: { label: 'Ocupada', textCls: 'text-[#9A3412] dark:text-[#D97706]' },
                por_cobrar: { label: 'Por cobrar', textCls: 'text-sky-700 dark:text-sky-400' },
                reservada: { label: 'Reservada', textCls: 'text-[#52525B] dark:text-[#A1A1AA]' },
              };
              const st = statusMeta[tbl.status];
              const totalQty = tbl.items.reduce((s, i) => s + i.quantity, 0);

              return (
                <div
                  key={tbl.id}
                  className={`rounded-lg border p-3.5 transition-colors flex flex-col justify-between gap-2 bg-white dark:bg-[#141416] ${
                    isSelected
                      ? 'border-[#9A3412] dark:border-[#D97706] bg-[#FAFAFA] dark:bg-[#1C1C20]'
                      : 'border-[#E7E5E4] dark:border-[#27272A] hover:border-[#9A3412]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTableId(tbl.id)}
                    className="w-full text-left flex items-start justify-between gap-1 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA] truncate">
                        {tbl.name}
                      </p>
                      <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate">
                        {zones.find((z) => z.id === tbl.zoneId)?.name || 'Salón'} · {tbl.capacity}p
                      </p>
                    </div>
                    <span className={`text-[11px] font-medium shrink-0 ${st.textCls}`}>
                      {st.label}
                    </span>
                  </button>

                  <div className="flex items-end justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedTableId(tbl.id)}
                      className="text-left text-[11px] text-[#71717A] space-y-0.5 flex-1 min-w-0 cursor-pointer"
                    >
                      {tbl.items.length > 0 ? (
                        <>
                          <p className="font-mono font-semibold tabular-nums text-sm text-[#18181B] dark:text-[#FAFAFA]">
                            {formatUSD(tTotal)}
                          </p>
                          <p className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {totalQty} {totalQty === 1 ? 'ítem' : 'ítems'} ·{' '}
                              {getElapsedText(tbl.openedAt)}
                            </span>
                          </p>
                        </>
                      ) : (
                        <p className="text-[#71717A]">Sin consumo</p>
                      )}
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setTableModal({
                            open: true,
                            editingId: tbl.id,
                            name: tbl.name,
                            zoneId: tbl.zoneId,
                            capacity: String(tbl.capacity),
                            status: tbl.status,
                            serverName: tbl.serverName || '',
                          })
                        }
                        aria-label={`Editar ${tbl.name}`}
                        className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTable(tbl)}
                        aria-label={`Eliminar ${tbl.name}`}
                        className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Table Workspace: Catalog + Ticket */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 xl:col-span-8">{renderCatalogPanel()}</div>
            <div className="lg:col-span-5 xl:col-span-4">{renderOrderTicketPanel()}</div>
          </div>
        </div>
      )}

      {/* TAB 2 & 3: PARA LLEVAR / BARRA RÁPIDA */}
      {(activeTab === 'llevar' || activeTab === 'barra') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 xl:col-span-8">{renderCatalogPanel()}</div>
          <div className="lg:col-span-5 xl:col-span-4">{renderOrderTicketPanel()}</div>
        </div>
      )}

      {/* TAB 4: HISTORIAL DE VENTAS Y EDICIÓN INTEGRAL POST-VENTA */}
      {activeTab === 'historial' && (
        <DataTableShell
          rows={filteredSales}
          columns={historyColumns}
          rowKey={(s) => s.id}
          searchQuery={histSearch}
          onSearchChange={setHistSearch}
          searchPlaceholder="Buscar por cliente, mesa, secuencial o referencia..."
          defaultSort={{ key: 'seq', dir: 'desc' }}
          emptyTitle="Sin ventas registradas"
          emptyDescription="Las ventas cobradas desde mesas, barra rápida o para llevar aparecerán aquí."
          filterSlot={
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'efectivo', label: 'Efectivo' },
                  { id: 'transferencia', label: 'Transferencia' },
                  { id: 'tarjeta', label: 'Tarjeta' },
                  { id: 'fiado', label: 'Fiado' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistFilterMethod(f.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    histFilterMethod === f.id
                      ? 'bg-[#9A3412] text-white'
                      : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          }
        />
      )}

      {/* MODAL: CHECKOUT (EFECTIVO CON PRESETS / TRANSFERENCIA + CAPTURA / MIXTO / FIADO) */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCompleteSale}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-xl w-full p-5 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <div>
                <h3 className="text-base font-semibold font-display">
                  Cobrar Cuenta ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatUSD(round2(activeTotals.total + activeTotals.containerDepositTotal))}
                  </span>
                </h3>
                <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  {checkoutTargetTableId ? selectedTable?.name : 'Venta directa'} ·{' '}
                  {activeItems.length} ítem(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Method Selector */}
            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  { id: 'efectivo', label: 'Efectivo', icon: Banknote },
                  { id: 'transferencia', label: 'Transf.', icon: Landmark },
                  { id: 'mixto', label: 'Mixto', icon: ArrowRightLeft },
                  { id: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
                  { id: 'fiado', label: 'Fiado', icon: User },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectPayTab(m.id)}
                    className={`py-2 px-1 rounded-md border text-[11px] font-medium flex flex-col items-center gap-1 transition-colors ${
                      payMethodTab === m.id
                        ? 'bg-[#9A3412] text-white border-[#9A3412]'
                        : 'border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Cash Quick Bills */}
            {(payMethodTab === 'efectivo' || payMethodTab === 'mixto') && (
              <div className="space-y-2 p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[#18181B] dark:text-[#FAFAFA]">
                    Efectivo recibido ($)
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {[5, 10, 20, 50].map((bill) => (
                      <button
                        key={bill}
                        type="button"
                        onClick={() => setCashTendered(String(bill))}
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] hover:border-[#9A3412] text-[11px] font-mono font-medium"
                      >
                        ${bill}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setCashTendered(
                          round2(activeTotals.total + activeTotals.containerDepositTotal).toFixed(2),
                        )
                      }
                      className="px-2 py-0.5 rounded-md bg-[#9A3412] text-white text-[11px] font-medium"
                    >
                      Exacto
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={cashTendered}
                  onChange={(e) => setCashTendered(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-sm font-semibold focus:outline-none focus:border-[#9A3412]"
                />
                {(() => {
                  const grand = round2(activeTotals.total + activeTotals.containerDepositTotal);
                  const nonCash = round2(
                    (Number(transferPaidInput) || 0) +
                      (Number(cardPaidInput) || 0) +
                      (Number(fiadoPaidInput) || 0),
                  );
                  const change = round2(
                    Math.max(0, (Number(cashTendered) || 0) - Math.max(0, grand - nonCash)),
                  );
                  return (
                    <p className="text-xs font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                      Vuelto / Cambio a entregar: {formatUSD(change)}
                    </p>
                  );
                })()}
              </div>
            )}

            {/* Transfer Details & Screenshot */}
            {(payMethodTab === 'transferencia' || payMethodTab === 'mixto') && (
              <div className="space-y-3 p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      Monto por Transferencia ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={transferPaidInput}
                      onChange={(e) => setTransferPaidInput(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Banco / Cuenta destino</label>
                    <select
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs"
                    >
                      {businessBanks.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                      {bankName && !businessBanks.includes(bankName) && (
                        <option value={bankName}>{bankName}</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">N° Comprobante / Ref.</label>
                    <input
                      type="text"
                      value={transferRef}
                      onChange={(e) => setTransferRef(e.target.value)}
                      placeholder="Ej. 00482910"
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Estado</label>
                    <select
                      value={transferStatus}
                      onChange={(e) =>
                        setTransferStatus(e.target.value as TransferVerificationStatus)
                      }
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs"
                    >
                      <option value="pendiente">Pendiente de revisar</option>
                      <option value="verificado">Verificado en cuenta</option>
                    </select>
                  </div>
                </div>

                <ImagePickerField
                  label="Captura o foto del comprobante de transferencia"
                  kind="transfer"
                  mediaId={transferMediaId}
                  onChange={(next) => setTransferMediaId(next.mediaId)}
                  compact
                />
              </div>
            )}

            {/* Mixed extra fields (Card / Fiado) */}
            {(payMethodTab === 'mixto' || payMethodTab === 'tarjeta' || payMethodTab === 'fiado') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(payMethodTab === 'mixto' || payMethodTab === 'tarjeta') && (
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Tarjeta ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={cardPaidInput}
                      onChange={(e) => setCardPaidInput(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                    />
                  </div>
                )}
                {(payMethodTab === 'mixto' || payMethodTab === 'fiado') && (
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Fiado a Crédito ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={fiadoPaidInput}
                      onChange={(e) => setFiadoPaidInput(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={emitSriRide}
                onChange={(e) => setEmitSriRide(e.target.checked)}
                className="w-4 h-4 accent-[#9A3412]"
              />
              <span>Generar ticket / comprobante electrónico SRI al finalizar</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E7E5E4] dark:border-[#27272A]">
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="px-4 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Confirmar Cobro</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: FULL POST-SALE EDIT (CUSTOMER, MODE, SERVER, PAYMENT & TRANSFER PROOF) */}
      {editSaleModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedSale}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <div>
                <h3 className="text-base font-semibold font-display">
                  Editar Venta · {editSaleModal.sale.invoiceSequential}
                </h3>
                <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  Total venta: {formatUSD(editSaleModal.sale.total)} · {editSaleModal.sale.tabLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditSaleModal(null)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1">Cliente registrado (opcional)</label>
                <select
                  value={editSaleModal.customerId}
                  onChange={(e) => {
                    const cust = state.customers.find((c) => c.id === e.target.value);
                    setEditSaleModal({
                      ...editSaleModal,
                      customerId: e.target.value,
                      customerName: cust ? cust.name : editSaleModal.customerName,
                      customerIdNumber: cust ? cust.idNumber : editSaleModal.customerIdNumber,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                >
                  <option value="">Personalizado / Consumidor Final</option>
                  {state.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.idNumber})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Nombre en comprobante</label>
                <input
                  type="text"
                  value={editSaleModal.customerName}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, customerName: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Cédula / RUC cliente</label>
                <input
                  type="text"
                  value={editSaleModal.customerIdNumber}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, customerIdNumber: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Modalidad</label>
                <select
                  value={editSaleModal.mode}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, mode: e.target.value as SaleMode })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                >
                  <option value="local">Consumo en local</option>
                  <option value="llevar">Para llevar</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Mesero / Atendió</label>
                <input
                  type="text"
                  value={editSaleModal.serverName}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, serverName: e.target.value })
                  }
                  list="servers-datalist"
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium mb-1">Notas de la venta</label>
                <input
                  type="text"
                  value={editSaleModal.notes}
                  onChange={(e) => setEditSaleModal({ ...editSaleModal, notes: e.target.value })}
                  placeholder="Observación interna o del pedido..."
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#E7E5E4] dark:border-[#27272A]">
              <div>
                <label className="block text-[11px] font-medium mb-1">Efectivo ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={editSaleModal.cashPaid}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, cashPaid: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Transferencia ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={editSaleModal.transferPaid}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, transferPaid: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Tarjeta ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={editSaleModal.cardPaid}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, cardPaid: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Fiado ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={editSaleModal.fiadoAmount}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, fiadoAmount: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium mb-1">Banco</label>
                <select
                  value={editSaleModal.bankName}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, bankName: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                >
                  {businessBanks.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                  {editSaleModal.bankName && !businessBanks.includes(editSaleModal.bankName) && (
                    <option value={editSaleModal.bankName}>{editSaleModal.bankName}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">N° Referencia</label>
                <input
                  type="text"
                  value={editSaleModal.transferRef}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, transferRef: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Estado Comprobante</label>
                <select
                  value={editSaleModal.transferStatus}
                  onChange={(e) =>
                    setEditSaleModal({
                      ...editSaleModal,
                      transferStatus: e.target.value as TransferVerificationStatus,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                >
                  <option value="pendiente">Pendiente de revisar</option>
                  <option value="verificado">Verificado</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Titular / Observación</label>
                <input
                  type="text"
                  value={editSaleModal.transferHolder}
                  onChange={(e) =>
                    setEditSaleModal({ ...editSaleModal, transferHolder: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                />
              </div>
            </div>

            <ImagePickerField
              label="Comprobante de transferencia"
              kind="transfer"
              mediaId={editSaleModal.transferMediaId}
              onChange={(next) =>
                setEditSaleModal({ ...editSaleModal, transferMediaId: next.mediaId })
              }
              compact
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditSaleModal(null)}
                className="px-4 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                Guardar Cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CREATE / EDIT TABLE */}
      {tableModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTableModal}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-base font-semibold font-display">
              {tableModal.editingId ? 'Editar Mesa' : 'Nueva Mesa'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Nombre o Número de Mesa</label>
                <input
                  type="text"
                  required
                  value={tableModal.name}
                  onChange={(e) => setTableModal({ ...tableModal, name: e.target.value })}
                  placeholder="Ej. MESA 1, VIP 2"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Zona</label>
                <select
                  value={tableModal.zoneId}
                  onChange={(e) => setTableModal({ ...tableModal, zoneId: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Capacidad (personas)</label>
                <input
                  type="number"
                  min={1}
                  value={tableModal.capacity}
                  onChange={(e) => setTableModal({ ...tableModal, capacity: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Estado inicial</label>
                <select
                  value={tableModal.status}
                  onChange={(e) =>
                    setTableModal({ ...tableModal, status: e.target.value as TableStatus })
                  }
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                >
                  <option value="libre">Libre</option>
                  <option value="ocupada">Ocupada</option>
                  <option value="por_cobrar">Por cobrar</option>
                  <option value="reservada">Reservada</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Mesero asignado</label>
                <input
                  type="text"
                  value={tableModal.serverName}
                  onChange={(e) => setTableModal({ ...tableModal, serverName: e.target.value })}
                  list="servers-datalist"
                  placeholder="Opcional"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTableModal(null)}
                className="px-4 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                Guardar Mesa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: MANAGE ZONES */}
      {zonesModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold font-display">Gestionar Zonas del Local</h3>
              <button
                type="button"
                onClick={() => setZonesModalOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newZoneName}
                onChange={(e) => setNewZoneName(e.target.value)}
                placeholder="Ej. Jardín, VIP..."
                className="flex-1 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newZoneName.trim()) return;
                  onUpdateState((prev) => ({
                    ...prev,
                    zones: [
                      ...(prev.zones || []),
                      {
                        id: `zone_${Date.now()}`,
                        name: newZoneName.trim(),
                        order: (prev.zones || []).length + 1,
                      },
                    ],
                  }));
                  setNewZoneName('');
                  showToast('Zona agregada');
                }}
                className="px-3.5 py-2 rounded-md bg-[#9A3412] text-white text-xs font-medium"
              >
                Agregar
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {zones.map((z) => (
                <div
                  key={z.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A]"
                >
                  {editingZoneId === z.id ? (
                    <input
                      type="text"
                      value={editingZoneName}
                      onChange={(e) => setEditingZoneName(e.target.value)}
                      className="flex-1 px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                    />
                  ) : (
                    <span className="text-xs font-medium">{z.name}</span>
                  )}
                  <div className="flex items-center gap-1">
                    {editingZoneId === z.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (!editingZoneName.trim()) return;
                          onUpdateState((prev) => ({
                            ...prev,
                            zones: (prev.zones || []).map((zn) =>
                              zn.id === z.id ? { ...zn, name: editingZoneName.trim() } : zn,
                            ),
                          }));
                          setEditingZoneId(null);
                        }}
                        className="px-2 py-1 rounded-md bg-emerald-700 text-white text-[11px]"
                      >
                        Guardar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingZoneId(z.id);
                          setEditingZoneName(z.name);
                        }}
                        className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A]"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    )}
                    {zones.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const fallbackZone = zones.find((x) => x.id !== z.id)!.id;
                          onUpdateState((prev) => ({
                            ...prev,
                            zones: (prev.zones || []).filter((x) => x.id !== z.id),
                            tables: (prev.tables || []).map((t) =>
                              t.zoneId === z.id ? { ...t, zoneId: fallbackZone } : t,
                            ),
                          }));
                          showToast('Zona eliminada');
                        }}
                        className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SPLIT BILL */}
      {splitModalTable && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold font-display">
                Dividir Cuenta · {splitModalTable.name}
              </h3>
              <button
                type="button"
                onClick={() => setSplitModalTable(null)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSplitMode('items')}
                className={`py-2 rounded-md text-xs font-medium ${
                  splitMode === 'items'
                    ? 'bg-[#9A3412] text-white'
                    : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]'
                }`}
              >
                Por productos
              </button>
              <button
                type="button"
                onClick={() => setSplitMode('equal')}
                className={`py-2 rounded-md text-xs font-medium ${
                  splitMode === 'equal'
                    ? 'bg-[#9A3412] text-white'
                    : 'bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A]'
                }`}
              >
                Partes iguales
              </button>
            </div>

            {splitMode === 'items' ? (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                <p className="text-xs text-[#71717A]">
                  Elige qué cantidades pasar a una segunda cuenta independiente:
                </p>
                {splitModalTable.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs"
                  >
                    <span className="truncate">
                      {item.name} (máx {item.quantity})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={item.quantity}
                      value={splitQtyMap[item.id] ?? 0}
                      onChange={(e) =>
                        setSplitQtyMap({
                          ...splitQtyMap,
                          [item.id]: Math.min(
                            item.quantity,
                            Math.max(0, parseInt(e.target.value, 10) || 0),
                          ),
                        })
                      }
                      className="w-16 px-2 py-1 rounded-md border border-[#E7E5E4] dark:border-[#27272A] font-mono text-center"
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    let created: RestaurantTable | null = null;
                    onUpdateState((prev) => {
                      const res = splitTableBillInState(prev, splitModalTable.id, splitQtyMap);
                      created = res.splitTable;
                      return res.nextState;
                    });
                    if (created) {
                      setSelectedTableId((created as RestaurantTable).id);
                      setSplitModalTable(null);
                      showToast('Cuenta dividida en nueva sub-mesa');
                    } else {
                      showToast('Selecciona al menos un producto y deja al menos uno en la mesa original', 'warning');
                    }
                  }}
                  className="w-full py-2 rounded-md bg-[#9A3412] text-white text-xs font-medium"
                >
                  Crear Cuenta Separada
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <label className="block font-medium">Número de personas</label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={splitEqualParts}
                  onChange={(e) => setSplitEqualParts(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] font-mono text-sm"
                />
                <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] flex justify-between items-center">
                  <span>Cuota por persona:</span>
                  <span className="text-lg font-mono font-semibold text-[#9A3412] dark:text-[#D97706]">
                    {formatUSD(
                      round2(
                        computeSaleTotals(splitModalTable.items).total /
                          Math.max(2, parseInt(splitEqualParts, 10) || 2),
                      ),
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSplitModalTable(null);
                    openCheckoutModal();
                  }}
                  className="w-full py-2 rounded-md bg-[#9A3412] text-white font-medium"
                >
                  Ir a Cobrar Cuenta (Mixto / Efectivo)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: MOVE / MERGE TABLES */}
      {transferActionModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-sm w-full p-5 space-y-4">
            <h3 className="text-base font-semibold font-display">
              {transferActionModal.kind === 'move'
                ? `Trasladar ${transferActionModal.sourceTable.name}`
                : `Unir ${transferActionModal.sourceTable.name} con otra mesa`}
            </h3>
            <select
              value={transferActionModal.targetId}
              onChange={(e) =>
                setTransferActionModal({ ...transferActionModal, targetId: e.target.value })
              }
              className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
            >
              {tables
                .filter((t) =>
                  transferActionModal.kind === 'move'
                    ? t.id !== transferActionModal.sourceTable.id && t.items.length === 0
                    : t.id !== transferActionModal.sourceTable.id,
                )
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.items.length > 0 ? 'Ocupada' : 'Libre'})
                  </option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferActionModal(null)}
                className="px-4 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!transferActionModal.targetId) return;
                  onUpdateState((prev) =>
                    transferActionModal.kind === 'move'
                      ? moveTableOrderInState(
                          prev,
                          transferActionModal.sourceTable.id,
                          transferActionModal.targetId,
                        )
                      : mergeTablesInState(
                          prev,
                          transferActionModal.sourceTable.id,
                          transferActionModal.targetId,
                        ),
                  );
                  setSelectedTableId(transferActionModal.targetId);
                  setTransferActionModal(null);
                  showToast(
                    transferActionModal.kind === 'move'
                      ? 'Pedido movido de mesa'
                      : 'Mesas unificadas',
                  );
                }}
                className="px-4 py-2 rounded-md bg-[#9A3412] text-white text-xs font-medium"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
