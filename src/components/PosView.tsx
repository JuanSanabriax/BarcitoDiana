import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Beer,
  CheckCircle2,
  CreditCard,
  Minus,
  Package,
  Plus,
  Recycle,
  Search,
  ShoppingCart,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  AppState,
  Combo,
  ModuleId,
  OpenTab,
  PaymentMethod,
  Product,
  ProductPresentation,
  ReturnableAction,
  Sale,
  SaleLineItem,
  SaleMode,
} from '../types/domain';
import {
  applySaleToState,
  computeSaleTotals,
  formatDateTime,
  formatUSD,
  round2,
  voidSaleInState,
} from '../utils/accounting';

interface PosViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenReceipt: (sale: Sale, initialTab?: 'ticket' | 'ride') => void;
  onNavigate?: (module: ModuleId) => void;
}

export function PosView({ state, onUpdateState, onOpenReceipt, onNavigate }: PosViewProps) {
  const [mode, setMode] = useState<SaleMode>('llevar');
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [newTabLabel, setNewTabLabel] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'cerveza' | 'licor' | 'bebida' | 'combos'>('all');
  const [search, setSearch] = useState('');

  // Takeaway direct cart
  const [takeawayCart, setTakeawayCart] = useState<SaleLineItem[]>([]);

  // Presentation / Returnable picker modal
  const [pendingProduct, setPendingProduct] = useState<Product | null>(null);
  const [selectedPresId, setSelectedPresId] = useState<string>('u');
  const [itemQty, setItemQty] = useState<number>(1);
  const [returnableAction, setReturnableAction] = useState<ReturnableAction>('trajo_vacio');

  // Checkout Modal
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('cust_final');
  const [discount, setDiscount] = useState<string>('0');
  const [cashPaid, setCashPaid] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [transferPaid, setTransferPaid] = useState<string>('0');
  const [cardPaid, setCardPaid] = useState<string>('0');
  const [fiadoAmount, setFiadoAmount] = useState<string>('0');
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>('efectivo');
  const [generateInvoice, setGenerateInvoice] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState('');

  // Recent sales / Void modal
  const [showHistory, setShowHistory] = useState(false);
  const [voidTargetSale, setVoidTargetSale] = useState<Sale | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  const cashIsOpen = state.cashSessions.some((s) => s.status === 'abierta');

  const activeTab: OpenTab | undefined = useMemo(
    () => state.openTabs.find((t) => t.id === activeTabId),
    [state.openTabs, activeTabId],
  );

  const currentItems: SaleLineItem[] =
    mode === 'local' ? activeTab?.items || [] : takeawayCart;

  const setCurrentItems = (updater: (prev: SaleLineItem[]) => SaleLineItem[]) => {
    if (mode === 'local') {
      if (!activeTab) return;
      onUpdateState((prev) => ({
        ...prev,
        openTabs: prev.openTabs.map((t) =>
          t.id === activeTab.id ? { ...t, items: updater(t.items) } : t,
        ),
      }));
    } else {
      setTakeawayCart(updater);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (!p.active) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'combos' && p.category !== categoryFilter) {
        return false;
      }
      if (categoryFilter === 'combos') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [state.products, categoryFilter, search]);

  const filteredCombos = useMemo(() => {
    if (categoryFilter !== 'all' && categoryFilter !== 'combos') return [];
    const q = search.trim().toLowerCase();
    return state.combos.filter(
      (c) => c.active && (!q || c.name.toLowerCase().includes(q)),
    );
  }, [state.combos, categoryFilter, search]);

  const totals = useMemo(
    () => computeSaleTotals(currentItems, Number(discount) || 0),
    [currentItems, discount],
  );

  const handleOpenProductPicker = (product: Product) => {
    if (mode === 'local' && !activeTab) {
      setBannerMsg('Selecciona o crea una mesa/cuenta abierta antes de agregar productos.');
      return;
    }
    setBannerMsg('');
    if (product.presentations.length === 1 && !product.isReturnable) {
      const pres = product.presentations[0];
      const unitPrice = mode === 'local'
        ? (pres.priceLocal ?? product.priceLocal)
        : (pres.priceTakeaway ?? product.priceTakeaway);

      addLineItem({
        id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: 'product',
        refId: product.id,
        name: product.name,
        category: product.category,
        presentationLabel: pres.label,
        unitsPerItem: pres.units,
        quantity: 1,
        unitPrice,
        unitCost: product.unitCost,
        taxRate: product.taxRate,
        isReturnable: false,
        containerTypeId: '',
        containerAction: 'none',
        containerQty: 0,
        containerDepositUnit: 0,
      });
      return;
    }

    setPendingProduct(product);
    setSelectedPresId(product.presentations[0]?.id || 'u');
    setItemQty(1);
    setReturnableAction(product.isReturnable ? 'trajo_vacio' : 'none');
  };

  const addLineItem = (newItem: SaleLineItem) => {
    setCurrentItems((prev) => {
      const idx = prev.findIndex(
        (i) =>
          i.kind === newItem.kind &&
          i.refId === newItem.refId &&
          i.presentationLabel === newItem.presentationLabel &&
          i.containerAction === newItem.containerAction,
      );
      if (idx >= 0) {
        return prev.map((item, k) =>
          k === idx
            ? {
                ...item,
                quantity: item.quantity + newItem.quantity,
                containerQty: item.containerQty + newItem.containerQty,
              }
            : item,
        );
      }
      return [...prev, newItem];
    });
  };

  const handleConfirmProductModal = () => {
    if (!pendingProduct) return;
    const pres: ProductPresentation =
      pendingProduct.presentations.find((p) => p.id === selectedPresId) ||
      pendingProduct.presentations[0];

    const unitPrice =
      mode === 'local'
        ? (pres.priceLocal ?? round2(pendingProduct.priceLocal * pres.units))
        : (pres.priceTakeaway ?? round2(pendingProduct.priceTakeaway * pres.units));

    const cont = state.containers.find((c) => c.id === pendingProduct.containerTypeId);
    const totalContainers = pendingProduct.isReturnable ? pres.units * itemQty : 0;

    addLineItem({
      id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'product',
      refId: pendingProduct.id,
      name: pendingProduct.name,
      category: pendingProduct.category,
      presentationLabel: pres.label,
      unitsPerItem: pres.units,
      quantity: itemQty,
      unitPrice,
      unitCost: pendingProduct.unitCost,
      taxRate: pendingProduct.taxRate,
      isReturnable: pendingProduct.isReturnable,
      containerTypeId: pendingProduct.containerTypeId,
      containerAction: pendingProduct.isReturnable ? returnableAction : 'none',
      containerQty:
        pendingProduct.isReturnable && returnableAction !== 'trajo_vacio'
          ? totalContainers
          : 0,
      containerDepositUnit: cont?.depositValue || 0,
    });
    setPendingProduct(null);
  };

  const handleAddCombo = (combo: Combo) => {
    if (mode === 'local' && !activeTab) {
      setBannerMsg('Selecciona o crea una mesa/cuenta abierta antes de agregar un combo.');
      return;
    }
    setBannerMsg('');
    const comboCost = combo.items.reduce((acc, ci) => {
      const p = state.products.find((pr) => pr.id === ci.productId);
      return acc + (p ? p.unitCost * ci.units : 0);
    }, 0);
    const unitPrice = mode === 'local' ? combo.priceLocal : combo.priceTakeaway;

    addLineItem({
      id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'combo',
      refId: combo.id,
      name: combo.name,
      category: 'combo',
      presentationLabel: 'Combo',
      unitsPerItem: 1,
      quantity: 1,
      unitPrice,
      unitCost: round2(comboCost),
      taxRate: combo.taxRate,
      isReturnable: false,
      containerTypeId: '',
      containerAction: 'none',
      containerQty: 0,
      containerDepositUnit: 0,
    });
  };

  const handleCreateTab = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newTabLabel.trim();
    if (!label) return;
    const id = `tab_${Date.now()}`;
    onUpdateState((prev) => ({
      ...prev,
      openTabs: [
        ...prev.openTabs,
        {
          id,
          label,
          customerId: 'cust_final',
          openedAt: new Date().toISOString(),
          items: [],
          notes: '',
        },
      ],
    }));
    setActiveTabId(id);
    setNewTabLabel('');
    setBannerMsg('');
  };

  const openCheckoutModal = () => {
    if (currentItems.length === 0) return;
    const tabCustId =
      mode === 'local' && activeTab?.customerId ? activeTab.customerId : 'cust_final';
    setSelectedCustomerId(tabCustId);
    setDiscount('0');
    const netTotal = computeSaleTotals(currentItems, 0).total;
    setCashPaid(netTotal.toFixed(2));
    setCashTendered(netTotal.toFixed(2));
    setTransferPaid('0');
    setCardPaid('0');
    setFiadoAmount('0');
    setCheckoutError('');
    setCheckoutOpen(true);
  };

  const handleConfirmSale = (e: React.FormEvent) => {
    e.preventDefault();
    const disc = Math.max(0, Number(discount) || 0);
    const recalculated = computeSaleTotals(currentItems, disc);
    const cash = Math.max(0, Number(cashPaid) || 0);
    const transfer = Math.max(0, Number(transferPaid) || 0);
    const card = Math.max(0, Number(cardPaid) || 0);
    const fiado = Math.max(0, Number(fiadoAmount) || 0);
    const tendered = Math.max(cash, Number(cashTendered) || cash);
    const sum = round2(cash + transfer + card + fiado);

    if (Math.abs(sum - recalculated.total) > 0.02) {
      setCheckoutError(
        `La suma de pagos (${formatUSD(sum)}) debe coincidir con el total de la venta (${formatUSD(recalculated.total)}).`,
      );
      return;
    }

    const customer =
      selectedCustomerId === 'cust_final'
        ? null
        : state.customers.find((c) => c.id === selectedCustomerId) || null;

    if (fiado > 0 && (!customer || customer.idType === 'consumidor_final')) {
      setCheckoutError(
        'Para registrar fiado debes seleccionar un cliente registrado (no Consumidor Final).',
      );
      return;
    }

    const saleId = `sale_${Date.now()}`;
    const changeGiven = round2(Math.max(0, tendered - cash));
    let createdSale: Sale | null = null;

    onUpdateState((prev) => {
      const res = applySaleToState(prev, {
        saleId,
        createdAt: new Date().toISOString(),
        mode,
        tabId: mode === 'local' ? activeTab?.id : undefined,
        tabLabel: mode === 'local' ? activeTab?.label || 'Local' : 'Para llevar',
        customerId: customer?.id || 'cust_final',
        customerName: customer?.name || 'Consumidor Final',
        customerIdType: customer?.idType || 'consumidor_final',
        customerIdNumber: customer?.idNumber || '9999999999999',
        customerEmail: customer?.email || '',
        customerPhone: customer?.phone || '',
        customerAddress: customer?.address || 'S/N',
        items: currentItems,
        discount: disc,
        cashPaid: cash,
        transferPaid: transfer,
        cardPaid: card,
        fiadoAmount: fiado,
        changeGiven,
        depositMethod,
        generateElectronicInvoice: generateInvoice,
      });
      createdSale = res.sale;
      return res.nextState;
    });

    if (mode === 'llevar') setTakeawayCart([]);
    else setActiveTabId('');
    setCheckoutOpen(false);
    setBannerMsg('Venta registrada correctamente.');
    if (createdSale) {
      onOpenReceipt(createdSale, generateInvoice ? 'ride' : 'ticket');
    }
  };

  const handleVoidSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTargetSale) return;
    onUpdateState((prev) =>
      voidSaleInState(
        prev,
        voidTargetSale.id,
        voidReason.trim() || 'Anulación solicitada desde POS',
      ),
    );
    setVoidTargetSale(null);
    setVoidReason('');
    setBannerMsg('Venta anulada y saldos/stock/envases reversados.');
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Punto de Venta Mixto
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Precios diferenciados para llevar o consumo en el local con control de envases
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('llevar')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'llevar'
                  ? 'bg-amber-700 text-white'
                  : 'text-stone-700 dark:text-stone-300'
              }`}
            >
              Para llevar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('local');
                if (!activeTabId && state.openTabs[0]) {
                  setActiveTabId(state.openTabs[0].id);
                }
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'local'
                  ? 'bg-amber-700 text-white'
                  : 'text-stone-700 dark:text-stone-300'
              }`}
            >
              Consumo en el local ({state.openTabs.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            {showHistory ? 'Volver a vender' : 'Historial / Anular'}
          </button>
        </div>
      </div>

      {!cashIsOpen && (
        <div className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] text-xs text-stone-700 dark:text-stone-300 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>La caja se encuentra cerrada. Abre un turno para cuadrar el arqueo diario.</span>
          </span>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('cash')}
              className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-semibold whitespace-nowrap"
            >
              Ir a Abrir Caja
            </button>
          )}
        </div>
      )}

      {bannerMsg && (
        <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>{bannerMsg}</span>
          <button
            type="button"
            onClick={() => setBannerMsg('')}
            className="font-semibold underline"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Open Tabs Bar when in Local Mode */}
      {mode === 'local' && !showHistory && (
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
              Cuentas abiertas por mesa o cliente
            </span>
            <form onSubmit={handleCreateTab} className="flex items-center gap-2">
              <input
                type="text"
                value={newTabLabel}
                onChange={(e) => setNewTabLabel(e.target.value)}
                placeholder="Ej. Mesa 1 o Barra"
                aria-label="Nombre de nueva cuenta abierta"
                className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-medium whitespace-nowrap"
              >
                + Abrir cuenta
              </button>
            </form>
          </div>

          <div className="flex flex-wrap gap-2">
            {state.openTabs.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                No hay cuentas abiertas. Crea una mesa arriba para ir agregando rondas.
              </p>
            ) : (
              state.openTabs.map((tab) => {
                const tabTotal = computeSaleTotals(tab.items, 0).total;
                const isSelected = tab.id === activeTabId;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTabId(tab.id)}
                    className={`px-3.5 py-2 rounded-xl border text-left transition-colors ${
                      isSelected
                        ? 'border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                        : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                    }`}
                  >
                    <p className="text-xs font-semibold whitespace-nowrap">{tab.label}</p>
                    <p className="text-[11px] font-mono tabular-nums opacity-80">
                      {tab.items.length} ítems · {formatUSD(tabTotal)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {showHistory ? (
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-stone-200 dark:border-stone-800">
            <h3 className="text-base font-semibold font-display">Ventas Recientes</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Comprobante</th>
                  <th className="text-left px-4 py-3 font-medium">Fecha</th>
                  <th className="text-left px-4 py-3 font-medium">Cliente / Modalidad</th>
                  <th className="text-right px-4 py-3 font-medium">Total</th>
                  <th className="text-right px-4 py-3 font-medium">Estado</th>
                  <th className="text-right px-4 py-3 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {state.sales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-xs text-stone-500">
                      Aún no se han registrado ventas en {state.config.businessName}.
                    </td>
                  </tr>
                ) : (
                  state.sales.slice(0, 25).map((sale) => (
                    <tr key={sale.id} className="hover:bg-stone-50/60 dark:hover:bg-stone-800/40">
                      <td className="px-4 py-3 font-mono text-xs">{sale.invoiceSequential}</td>
                      <td className="px-4 py-3 text-xs text-stone-600 dark:text-stone-400">
                        {formatDateTime(sale.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-stone-900 dark:text-stone-100">
                          {sale.customerName}
                        </p>
                        <p className="text-stone-500 dark:text-stone-400">
                          {sale.mode === 'local' ? `Local (${sale.tabLabel})` : 'Para llevar'}
                          {sale.fiadoAmount > 0 ? ` · Fiado ${formatUSD(sale.fiadoAmount)}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                        {formatUSD(sale.total)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-medium">
                        <span
                          className={
                            sale.status === 'anulada'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-green-700 dark:text-green-400'
                          }
                        >
                          {sale.status === 'anulada' ? 'Anulada' : 'Completada'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(sale, 'ticket')}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs hover:bg-stone-100 dark:hover:bg-stone-800"
                        >
                          Ticket / SRI
                        </button>
                        {sale.status === 'completada' && (
                          <button
                            type="button"
                            onClick={() => setVoidTargetSale(sale)}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            Anular
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Product Catalog */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar cerveza, whisky, ron, hielo o SKU..."
                  aria-label="Buscar producto en punto de venta"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] text-sm focus:outline-none focus:ring-2 focus:ring-amber-600"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'Todo' },
                    { id: 'cerveza', label: 'Cervezas' },
                    { id: 'licor', label: 'Licores' },
                    { id: 'bebida', label: 'Bebidas/Hielo' },
                    { id: 'combos', label: 'Combos' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      categoryFilter === cat.id
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {currentItems.length > 0 && (
              <div className="lg:hidden flex items-center justify-between gap-3 p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/30">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 truncate">
                    {currentItems.reduce((acc, i) => acc + i.quantity, 0)} ítems en pedido
                  </p>
                  <p className="text-sm font-bold font-mono tabular-nums text-amber-900 dark:text-amber-100">
                    Total {formatUSD(totals.total)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById('pos-cart-panel')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="px-3.5 py-2 rounded-lg bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Ver / Cobrar
                </button>
              </div>
            )}

            {filteredProducts.length === 0 && filteredCombos.length === 0 ? (
              <div className="bg-white dark:bg-[#1C1917] border border-dashed border-stone-300 dark:border-stone-700 rounded-2xl p-10 text-center space-y-3">
                <Package className="w-10 h-10 text-stone-300 dark:text-stone-700 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                    {state.products.length === 0
                      ? 'Tu catálogo está vacío'
                      : 'No hay productos que coincidan con tu búsqueda'}
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {state.products.length === 0
                      ? 'Registra tus cervezas, licores, bebidas y presentaciones en Inventario para empezar a vender.'
                      : 'Prueba cambiando el filtro de categoría o limpiando el buscador.'}
                  </p>
                </div>
                {state.products.length === 0 && onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('inventory')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Agregar primer producto</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {filteredCombos.map((combo) => {
                  const price = mode === 'local' ? combo.priceLocal : combo.priceTakeaway;
                  return (
                    <button
                      key={combo.id}
                      type="button"
                      onClick={() => handleAddCombo(combo)}
                      className="min-h-[104px] text-left p-3.5 rounded-2xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/20 hover:border-amber-600 transition-colors flex flex-col justify-between gap-2"
                    >
                      <div>
                        <p className="text-[11px] font-medium text-amber-800 dark:text-amber-400">
                          Combo promocional
                        </p>
                        <p className="text-sm font-semibold text-stone-900 dark:text-stone-50 line-clamp-2">
                          {combo.name}
                        </p>
                      </div>
                      <p className="text-base font-bold font-mono tabular-nums text-amber-800 dark:text-amber-300">
                        {formatUSD(price)}
                      </p>
                    </button>
                  );
                })}

                {filteredProducts.map((product) => {
                  const price = mode === 'local' ? product.priceLocal : product.priceTakeaway;
                  const low = product.stockUnits <= product.minStockUnits;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => handleOpenProductPicker(product)}
                      className="min-h-[104px] text-left p-3.5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] hover:border-amber-600 transition-colors flex flex-col justify-between gap-2"
                    >
                      <div>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                          {product.subCategory || product.brand || product.category}
                          {product.isReturnable ? ' · Retornable' : ''}
                        </p>
                        <p className="text-sm font-semibold text-stone-900 dark:text-stone-50 line-clamp-2">
                          {product.name}
                        </p>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-base font-bold font-mono tabular-nums text-stone-900 dark:text-stone-50">
                          {formatUSD(price)}
                        </span>
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            low
                              ? 'text-red-700 dark:text-red-400 font-semibold'
                              : 'text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          Stock: {product.stockUnits}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Cart / Tab Panel */}
          <div
            id="pos-cart-panel"
            className="lg:col-span-5 xl:col-span-4 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-4 space-y-4 lg:sticky lg:top-20"
          >
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <ShoppingCart className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <h3 className="text-base font-semibold font-display truncate">
                  {mode === 'local'
                    ? activeTab
                      ? activeTab.label
                      : 'Sin mesa seleccionada'
                    : 'Pedido Para Llevar'}
                </h3>
              </div>
              {currentItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCurrentItems(() => [])}
                  className="text-xs text-stone-500 hover:text-red-600 whitespace-nowrap"
                >
                  Vaciar
                </button>
              )}
            </div>

            {currentItems.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Beer className="w-8 h-8 text-stone-300 dark:text-stone-700 mx-auto" />
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  Toca cualquier producto para agregarlo al pedido.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {currentItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl border border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400">
                          {item.presentationLabel} ({item.unitsPerItem * item.quantity} u.)
                          {item.isReturnable &&
                            ` · ${
                              item.containerAction === 'trajo_vacio'
                                ? 'Trajo envase'
                                : item.containerAction === 'dejo_deposito'
                                  ? `Depósito ${formatUSD(item.containerQty * item.containerDepositUnit)}`
                                  : 'Envase prestado'
                            }`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentItems((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        aria-label={`Quitar ${item.name}`}
                        className="text-stone-400 hover:text-red-600 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Disminuir ${item.name}`}
                          onClick={() =>
                            setCurrentItems((prev) =>
                              prev
                                .map((x) =>
                                  x.id === item.id
                                    ? {
                                        ...x,
                                        quantity: x.quantity - 1,
                                        containerQty:
                                          x.containerAction === 'trajo_vacio'
                                            ? 0
                                            : x.unitsPerItem * Math.max(0, x.quantity - 1),
                                      }
                                    : x,
                                )
                                .filter((x) => x.quantity > 0),
                            )
                          }
                          className="w-7 h-7 rounded-lg border border-stone-200 dark:border-stone-700 flex items-center justify-center"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-mono tabular-nums font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Aumentar ${item.name}`}
                          onClick={() =>
                            setCurrentItems((prev) =>
                              prev.map((x) =>
                                x.id === item.id
                                  ? {
                                      ...x,
                                      quantity: x.quantity + 1,
                                      containerQty:
                                        x.containerAction === 'trajo_vacio'
                                          ? 0
                                          : x.unitsPerItem * (x.quantity + 1),
                                    }
                                  : x,
                              ),
                            )
                          }
                          className="w-7 h-7 rounded-lg border border-stone-200 dark:border-stone-700 flex items-center justify-center"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="text-sm font-bold font-mono tabular-nums">
                        {formatUSD(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-stone-200 dark:border-stone-800 pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>Subtotal sin impuestos</span>
                <span className="font-mono tabular-nums">{formatUSD(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>IVA</span>
                <span className="font-mono tabular-nums">{formatUSD(totals.taxTotal)}</span>
              </div>
              {totals.containerDepositTotal > 0 && (
                <div className="flex justify-between text-amber-700 dark:text-amber-400">
                  <span>Garantía envases (custodia)</span>
                  <span className="font-mono tabular-nums">
                    +{formatUSD(totals.containerDepositTotal)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold pt-1 border-t border-stone-200 dark:border-stone-800">
                <span>Total a cobrar</span>
                <span className="font-mono tabular-nums">
                  {formatUSD(totals.total + totals.containerDepositTotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={currentItems.length === 0}
              onClick={openCheckoutModal}
              className="w-full py-3 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-40 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
            >
              <CreditCard className="w-4 h-4" />
              <span>{mode === 'local' ? 'Cobrar Cuenta' : 'Cobrar Venta'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Presentation & Returnable Prompt Modal */}
      {pendingProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-4">
            <div>
              <h3 className="text-lg font-bold font-display">{pendingProduct.name}</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Stock disponible: {pendingProduct.stockUnits} unidades base
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Presentación
              </p>
              <div className="grid grid-cols-1 gap-2">
                {pendingProduct.presentations.map((pres) => {
                  const pPrice =
                    mode === 'local'
                      ? (pres.priceLocal ?? round2(pendingProduct.priceLocal * pres.units))
                      : (pres.priceTakeaway ?? round2(pendingProduct.priceTakeaway * pres.units));
                  return (
                    <button
                      key={pres.id}
                      type="button"
                      onClick={() => setSelectedPresId(pres.id)}
                      className={`p-3 rounded-xl border text-left flex items-center justify-between ${
                        selectedPresId === pres.id
                          ? 'border-amber-700 bg-amber-50 dark:bg-amber-950/40'
                          : 'border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      <span className="text-sm font-medium">
                        {pres.label} ({pres.units} {pres.units === 1 ? 'unidad' : 'unidades'})
                      </span>
                      <span className="font-mono tabular-nums font-bold text-sm">
                        {formatUSD(pPrice)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label htmlFor="pos-qty" className="text-xs font-semibold">
                Cantidad
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setItemQty((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 flex items-center justify-center"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="pos-qty"
                  type="number"
                  min={1}
                  value={itemQty}
                  onChange={(e) => setItemQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 text-center py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setItemQty((q) => q + 1)}
                  className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {pendingProduct.isReturnable && (
              <div className="space-y-2 p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-400">
                  <Recycle className="w-4 h-4" />
                  <span>Producto retornable — ¿Qué ocurre con el envase?</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {[
                    { id: 'trajo_vacio', label: 'El cliente trajo envase vacío' },
                    { id: 'dejo_deposito', label: 'Dejó depósito en garantía (custodia)' },
                    { id: 'prestado', label: 'Se lleva envase prestado (fiado de casco)' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setReturnableAction(opt.id as ReturnableAction)}
                      className={`px-3 py-2 rounded-lg text-xs text-left border ${
                        returnableAction === opt.id
                          ? 'border-amber-700 bg-amber-100/70 dark:bg-amber-950 font-semibold'
                          : 'border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingProduct(null)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmProductModal}
                className="flex-1 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
              >
                Agregar al pedido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmSale}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold font-display">Finalizar Cobro</h3>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Cerrar cobro"
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label htmlFor="pos-customer" className="block text-xs font-semibold mb-1">
                Cliente (para factura o fiado)
              </label>
              <select
                id="pos-customer"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              >
                <option value="cust_final">Consumidor Final (9999999999999)</option>
                {state.customers
                  .filter((c) => c.id !== 'cust_final')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.idNumber || 'Sin ID'}) — Saldo: {formatUSD(c.balance)}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pos-discount" className="block text-xs font-medium mb-1">
                  Descuento ($)
                </label>
                <input
                  id="pos-discount"
                  type="number"
                  step="0.01"
                  min={0}
                  value={discount}
                  onChange={(e) => {
                    setDiscount(e.target.value);
                    const newTot = computeSaleTotals(currentItems, Number(e.target.value) || 0).total;
                    setCashPaid(newTot.toFixed(2));
                    setCashTendered(newTot.toFixed(2));
                    setTransferPaid('0');
                    setCardPaid('0');
                    setFiadoAmount('0');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
              <div className="p-3 rounded-xl bg-stone-100 dark:bg-stone-800/70 flex flex-col justify-center">
                <span className="text-[11px] text-stone-500">Total venta</span>
                <span className="text-lg font-bold font-mono tabular-nums">
                  {formatUSD(computeSaleTotals(currentItems, Number(discount) || 0).total)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Desglose de pago (permite pagos mixtos o fiado parcial/total)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-cash" className="block text-xs text-stone-500 mb-1">
                    Efectivo ($)
                  </label>
                  <input
                    id="pay-cash"
                    type="number"
                    step="0.01"
                    min={0}
                    value={cashPaid}
                    onChange={(e) => setCashPaid(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pay-transfer" className="block text-xs text-stone-500 mb-1">
                    Transferencia ($)
                  </label>
                  <input
                    id="pay-transfer"
                    type="number"
                    step="0.01"
                    min={0}
                    value={transferPaid}
                    onChange={(e) => setTransferPaid(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pay-card" className="block text-xs text-stone-500 mb-1">
                    Tarjeta ($)
                  </label>
                  <input
                    id="pay-card"
                    type="number"
                    step="0.01"
                    min={0}
                    value={cardPaid}
                    onChange={(e) => setCardPaid(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pay-fiado" className="block text-xs text-stone-500 mb-1">
                    Fiado / Por cobrar ($)
                  </label>
                  <input
                    id="pay-fiado"
                    type="number"
                    step="0.01"
                    min={0}
                    value={fiadoAmount}
                    onChange={(e) => setFiadoAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                  />
                </div>
              </div>
            </div>

            {Number(cashPaid) > 0 && (
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
                <div>
                  <label htmlFor="pay-tendered" className="block text-xs text-stone-500 mb-1">
                    Efectivo recibido ($)
                  </label>
                  <input
                    id="pay-tendered"
                    type="number"
                    step="0.01"
                    min={0}
                    value={cashTendered}
                    onChange={(e) => setCashTendered(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 font-mono text-sm"
                  />
                </div>
                <div className="flex flex-col justify-center">
                  <span className="text-xs text-stone-500">Cambio a devolver</span>
                  <span className="text-base font-bold font-mono tabular-nums text-green-700 dark:text-green-400">
                    {formatUSD(
                      Math.max(0, (Number(cashTendered) || 0) - (Number(cashPaid) || 0)),
                    )}
                  </span>
                </div>
              </div>
            )}

            {totals.containerDepositTotal > 0 && (
              <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-2 text-xs">
                <p className="font-semibold text-amber-900 dark:text-amber-300">
                  Depósito de envases en custodia: {formatUSD(totals.containerDepositTotal)}
                </p>
                <p className="text-amber-800 dark:text-amber-400">
                  Se registra como garantía en custodia (no se suma a tus ventas ni ganancia).
                </p>
                <div className="flex items-center gap-2">
                  <span>Recibido en:</span>
                  <select
                    value={depositMethod}
                    onChange={(e) => setDepositMethod(e.target.value as PaymentMethod)}
                    className="px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-900"
                  >
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                  </select>
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={generateInvoice}
                onChange={(e) => setGenerateInvoice(e.target.checked)}
                className="w-4 h-4 accent-amber-700 rounded"
              />
              <span>Emitir Factura Electrónica SRI ({state.config.sriEnvironment === 'pruebas' ? 'Modo prueba' : 'Producción'})</span>
            </label>

            {checkoutError && (
              <p className="text-xs text-red-700 dark:text-red-400">{checkoutError}</p>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirmar Venta</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Void Sale Modal */}
      {voidTargetSale && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleVoidSale}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display text-red-700 dark:text-red-400">
              Anular venta {voidTargetSale.invoiceSequential}
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Al anular por {formatUSD(voidTargetSale.total)}, se devolverá el stock al inventario, se reversará el ingreso en caja/banco, el saldo fiado y los envases prestados/en garantía.
            </p>
            <div>
              <label htmlFor="void-reason" className="block text-xs font-medium mb-1">
                Motivo de anulación
              </label>
              <input
                id="void-reason"
                type="text"
                required
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Ej. Error de digitación / cliente desistió"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setVoidTargetSale(null)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-sm font-semibold"
              >
                Confirmar Anulación
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
