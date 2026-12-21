import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Edit3,
  Layers,
  PackageMinus,
  PackagePlus,
  Plus,
  ScanBarcode,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { useMediaUrl } from '../services/mediaStore';
import type {
  AppState,
  CategoryDef,
  Product,
  ProductCategory,
  ProductPresentation,
  StockMovement,
  UnitDef,
} from '../types/domain';
import {
  appendAuditLog,
  computeMargin,
  formatDateTime,
  formatUSD,
  round2,
} from '../utils/accounting';
import { getDefaultProductImage } from '../utils/productImages';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { CombosView } from './CombosView';
import { DataTableShell, type TableColumn } from './DataTableShell';
import { ImagePickerField } from './ImagePickerField';
import { useUiFeedback } from './ToastContext';

interface InventoryViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

function ProductTableThumb({
  mediaId,
  imageUrl,
  name,
  category,
}: {
  mediaId?: string;
  imageUrl?: string;
  name: string;
  category: string;
}) {
  const fallbackImg =
    imageUrl || getDefaultProductImage({ name, brand: '', category, subCategory: '' });
  const src = useMediaUrl(mediaId, fallbackImg);
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className="w-10 h-10 rounded-lg object-cover border border-[#D4AF37]/25 shrink-0 bg-[#0A0A0C] shadow-sm"
      />
    );
  }
  return (
    <div className="w-10 h-10 rounded-lg border border-black/10 dark:border-[#D4AF37]/20 bg-[#FAFAFA] dark:bg-[#0A0A0C] flex items-center justify-center text-[11px] font-semibold text-[#71717A] shrink-0">
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}

export function InventoryView({ state, onUpdateState }: InventoryViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const [subTab, setSubTab] = useState<'productos' | 'combos' | 'categorias' | 'kardex'>(
    'productos',
  );
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ProductCategory>('all');
  const [kardexSearch, setKardexSearch] = useState('');

  // Product modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);

  // Merma modal
  const [mermaTarget, setMermaTarget] = useState<Product | null>(null);
  const [mermaQty, setMermaQty] = useState('1');
  const [mermaReason, setMermaReason] = useState('Botella rota');

  // Quick Restock (+ Stock) modal
  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState('12');
  const [restockReason, setRestockReason] = useState('Reposición rápida');

  // Barcode scanner inside product modal
  const [scannerOpen, setScannerOpen] = useState(false);

  // Form states for Product Modal
  const [pName, setPName] = useState('');
  const [pBrand, setPBrand] = useState('');
  const [pCat, setPCat] = useState<ProductCategory>('cerveza');
  const [pSubCat, setPSubCat] = useState('');
  const [pSku, setPSku] = useState('');
  const [pUnitId, setPUnitId] = useState('');
  const [pReturnable, setPReturnable] = useState(false);
  const [pContainerId, setPContainerId] = useState('');
  const [pUnitCost, setPUnitCost] = useState('');
  const [pPriceTakeaway, setPPriceTakeaway] = useState('');
  const [pPriceLocal, setPPriceLocal] = useState('');
  const [pTaxRatePct, setPTaxRatePct] = useState('');
  const [pStock, setPStock] = useState('');
  const [pMinStock, setPMinStock] = useState('');
  const [pPresText, setPPresText] = useState('Unidad:1');
  const [pMediaId, setPMediaId] = useState<string | undefined>(undefined);
  const [pImageUrl, setPImageUrl] = useState<string | undefined>(undefined);
  const [pActive, setPActive] = useState(true);

  // Categories & Units form states
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#9A3412');
  const [editingCat, setEditingCat] = useState<CategoryDef | null>(null);

  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitShort, setNewUnitShort] = useState('');
  const [newUnitQty, setNewUnitQty] = useState('1');
  const [editingUnit, setEditingUnit] = useState<UnitDef | null>(null);

  const categories = state.categories || [];
  const units = state.units || [];

  const defaultTaxPctString =
    state.config.defaultTaxRate !== null
      ? String(round2(state.config.defaultTaxRate * 100))
      : '';

  const openNewProduct = () => {
    setEditingProduct(null);
    setPName('');
    setPBrand('');
    setPCat(categories[0]?.id || 'cerveza');
    setPSubCat('');
    setPSku(`SKU-${Date.now().toString().slice(-5)}`);
    setPUnitId(units[0]?.id || 'unit_u');
    setPReturnable(false);
    setPContainerId(state.containers[0]?.id || '');
    setPUnitCost('');
    setPPriceTakeaway('');
    setPPriceLocal('');
    setPTaxRatePct(defaultTaxPctString);
    setPStock('');
    setPMinStock('');
    setPPresText('Unidad:1');
    setPMediaId(undefined);
    setPImageUrl(undefined);
    setPActive(true);
    setProductModalOpen(true);
  };

  const openEditProduct = (prod: Product) => {
    setEditingProduct(prod);
    setPName(prod.name);
    setPBrand(prod.brand);
    setPCat(prod.category);
    setPSubCat(prod.subCategory);
    setPSku(prod.sku);
    setPUnitId(prod.unitId || units[0]?.id || 'unit_u');
    setPReturnable(prod.isReturnable);
    setPContainerId(prod.containerTypeId || state.containers[0]?.id || '');
    setPUnitCost(String(prod.unitCost));
    setPPriceTakeaway(String(prod.priceTakeaway));
    setPPriceLocal(String(prod.priceLocal));
    setPTaxRatePct(String(round2(prod.taxRate * 100)));
    setPStock(String(prod.stockUnits));
    setPMinStock(String(prod.minStockUnits));
    setPPresText(prod.presentations.map((pr) => `${pr.label}:${pr.units}`).join(', '));
    setPMediaId(prod.mediaId);
    setPImageUrl(prod.imageUrl);
    setPActive(prod.active);
    setProductModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPres: ProductPresentation[] = pPresText
      .split(',')
      .map((chunk, idx) => {
        const [lbl, qtyRaw] = chunk.split(':').map((s) => s.trim());
        const u = Math.max(1, Number(qtyRaw) || 1);
        return {
          id: `pr_${idx}_${u}`,
          label: lbl || (u === 1 ? 'Unidad' : `Pack x${u}`),
          units: u,
        };
      })
      .filter((x) => x.label);

    const presentations =
      parsedPres.length > 0 ? parsedPres : [{ id: 'u', label: 'Unidad', units: 1 }];
    const taxPct = Math.max(0, Math.min(100, Number(pTaxRatePct) || 0));
    const unitDef = units.find((u) => u.id === pUnitId);

    const payload: Product = {
      id: editingProduct ? editingProduct.id : `prod_${Date.now()}`,
      name: pName.trim(),
      brand: pBrand.trim(),
      category: pCat,
      subCategory: pSubCat.trim(),
      sku: pSku.trim(),
      unitId: pUnitId || undefined,
      unitLabel: unitDef?.shortLabel || editingProduct?.unitLabel || 'u.',
      isReturnable: pReturnable,
      containerTypeId: pReturnable ? pContainerId : '',
      unitCost: round2(Number(pUnitCost) || 0),
      priceTakeaway: round2(Number(pPriceTakeaway) || 0),
      priceLocal: round2(Number(pPriceLocal) || 0),
      taxRate: round2(taxPct / 100),
      stockUnits: Math.max(0, Number(pStock) || 0),
      minStockUnits: Math.max(0, Number(pMinStock) || 0),
      presentations,
      mediaId: pMediaId,
      imageUrl: pImageUrl,
      active: pActive,
    };

    onUpdateState((prev) => {
      const exists = prev.products.some((p) => p.id === payload.id);
      const nextProducts = exists
        ? prev.products.map((p) => (p.id === payload.id ? payload : p))
        : [payload, ...prev.products];
      return appendAuditLog(
        { ...prev, products: nextProducts },
        {
          action: exists ? 'editar' : 'crear',
          entity: 'Producto',
          detail: `${exists ? 'Actualizado' : 'Creado'} "${payload.name}" (Stock: ${payload.stockUnits}, Local: ${formatUSD(payload.priceLocal)})`,
        },
      );
    });
    showToast(editingProduct ? 'Producto actualizado' : 'Producto guardado', 'success');
    setProductModalOpen(false);
  };

  const handleDeleteProduct = async (prod: Product) => {
    const usedInCombos = state.combos.filter((c) =>
      c.items.some((i) => i.productId === prod.id),
    );
    const hasHistory =
      state.sales.some((s) => s.items.some((i) => i.refId === prod.id)) ||
      state.purchases.some((p) => p.items.some((i) => i.productId === prod.id));

    const ok = await confirm({
      title: `Eliminar "${prod.name}"`,
      message:
        usedInCombos.length > 0
          ? `Este producto forma parte de ${usedInCombos.length} combo(s) (${usedInCombos.map((c) => c.name).join(', ')}). Si continúas, se eliminará del catálogo y se quitará de esos combos.`
          : hasHistory
            ? 'Este producto tiene ventas o compras pasadas. Se eliminará del inventario actual conservando los recibos históricos.'
            : 'Se eliminará permanentemente del inventario.',
      confirmLabel: 'Sí, eliminar producto',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) => {
      const nextCombos = prev.combos.map((c) => ({
        ...c,
        items: c.items.filter((i) => i.productId !== prod.id),
      }));
      return appendAuditLog(
        {
          ...prev,
          products: prev.products.filter((p) => p.id !== prod.id),
          combos: nextCombos,
        },
        {
          action: 'eliminar',
          entity: 'Producto',
          detail: `Eliminado producto "${prod.name}" (${prod.sku})`,
        },
      );
    });
    showToast(`Producto "${prod.name}" eliminado`, 'info');
  };

  const handleRegisterMerma = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mermaTarget) return;
    const qty = Math.max(1, Number(mermaQty) || 1);
    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          products: prev.products.map((p) =>
            p.id === mermaTarget.id ? { ...p, stockUnits: Math.max(0, p.stockUnits - qty) } : p,
          ),
          stockMovements: [
            {
              id: `sm_merma_${Date.now()}`,
              productId: mermaTarget.id,
              productName: mermaTarget.name,
              createdAt: new Date().toISOString(),
              type: 'merma',
              quantityDelta: -qty,
              unitCost: mermaTarget.unitCost,
              reason: mermaReason.trim() || 'Ajuste por merma',
            },
            ...prev.stockMovements,
          ],
        },
        {
          action: 'editar',
          entity: 'Inventario / Merma',
          detail: `Merma -${qty} de "${mermaTarget.name}" (${mermaReason})`,
        },
      ),
    );
    showToast(`Merma registrada: -${qty} ${mermaTarget.name}`, 'warning');
    setMermaTarget(null);
  };

  const applyQuickRestock = (prod: Product, addUnits: number, reasonText: string) => {
    const qty = Math.max(1, Math.round(addUnits));
    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          products: prev.products.map((p) =>
            p.id === prod.id ? { ...p, stockUnits: round2(p.stockUnits + qty) } : p,
          ),
          stockMovements: [
            {
              id: `sm_in_${Date.now()}`,
              productId: prod.id,
              productName: prod.name,
              createdAt: new Date().toISOString(),
              type: 'entrada',
              quantityDelta: qty,
              unitCost: prod.unitCost,
              reason: reasonText.trim() || 'Reposición rápida de stock',
            },
            ...prev.stockMovements,
          ],
        },
        {
          action: 'editar',
          entity: 'Inventario / Stock',
          detail: `+${qty} u. en "${prod.name}" (${reasonText})`,
        },
      ),
    );
    showToast(`+${qty} ${prod.unitLabel || 'u.'} sumadas a ${prod.name}`, 'success');
    setRestockTarget(null);
  };

  const handleRegisterRestock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    const qty = Math.max(1, Number(restockQty) || 1);
    applyQuickRestock(restockTarget, qty, restockReason);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const id = editingCat
      ? editingCat.id
      : newCatName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || `cat_${Date.now()}`;

    const catObj: CategoryDef = {
      id,
      name: newCatName.trim(),
      color: newCatColor || '#9A3412',
    };

    onUpdateState((prev) => {
      const exists = (prev.categories || []).some((c) => c.id === id);
      return appendAuditLog(
        {
          ...prev,
          categories: exists
            ? (prev.categories || []).map((c) => (c.id === id ? catObj : c))
            : [...(prev.categories || []), catObj],
        },
        {
          action: exists ? 'editar' : 'crear',
          entity: 'Categoría',
          detail: `${exists ? 'Editada' : 'Creada'} categoría "${catObj.name}"`,
        },
      );
    });
    setEditingCat(null);
    setNewCatName('');
    showToast('Categoría guardada', 'success');
  };

  const handleDeleteCategory = async (cat: CategoryDef) => {
    const ok = await confirm({
      title: `Eliminar categoría "${cat.name}"`,
      message:
        'Los productos existentes mantendrán su etiqueta actual o podrás editarlos luego.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => ({
      ...prev,
      categories: (prev.categories || []).filter((c) => c.id !== cat.id),
    }));
    showToast('Categoría eliminada', 'info');
  };

  const handleSaveUnit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnitName.trim()) return;
    const id = editingUnit ? editingUnit.id : `unit_${Date.now()}`;
    const unitObj: UnitDef = {
      id,
      name: newUnitName.trim(),
      shortLabel: newUnitShort.trim() || newUnitName.trim().slice(0, 4),
      defaultUnits: Math.max(1, Number(newUnitQty) || 1),
    };
    onUpdateState((prev) => {
      const exists = (prev.units || []).some((u) => u.id === id);
      return {
        ...prev,
        units: exists
          ? (prev.units || []).map((u) => (u.id === id ? unitObj : u))
          : [...(prev.units || []), unitObj],
      };
    });
    setEditingUnit(null);
    setNewUnitName('');
    setNewUnitShort('');
    setNewUnitQty('1');
    showToast('Unidad guardada', 'success');
  };

  const handleDeleteUnit = async (u: UnitDef) => {
    const ok = await confirm({
      title: `Eliminar unidad "${u.name}"`,
      message: 'Se quitará de la lista de unidades disponibles.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    onUpdateState((prev) => ({
      ...prev,
      units: (prev.units || []).filter((x) => x.id !== u.id),
    }));
    showToast('Unidad eliminada', 'info');
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.subCategory.toLowerCase().includes(q)
      );
    });
  }, [state.products, catFilter, search]);

  const filteredKardex = useMemo(() => {
    const q = kardexSearch.trim().toLowerCase();
    const list = state.stockMovements.slice(0, 120);
    if (!q) return list;
    return list.filter(
      (m) =>
        m.productName.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        m.type.toLowerCase().includes(q),
    );
  }, [state.stockMovements, kardexSearch]);

  const modalMarginPreview = computeMargin(
    Number(pUnitCost) || 0,
    Number(pPriceLocal) || 0,
  );

  const productColumns: TableColumn<Product>[] = [
    {
      key: 'nombre',
      header: 'Producto',
      sortValue: (p) => p.name,
      render: (p) => {
        const catLabel = categories.find((c) => c.id === p.category)?.name || p.category;
        return (
          <div className="flex items-center gap-3 min-w-[200px]">
            <ProductTableThumb
              mediaId={p.mediaId}
              imageUrl={p.imageUrl}
              name={p.name}
              category={p.category}
            />
            <div className="min-w-0">
              <p className="font-semibold text-[#18181B] dark:text-[#FAFAFA] text-xs truncate">
                {p.name}
                {!p.active ? ' · Inactivo' : ''}
              </p>
              <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate">
                {p.sku} · {p.brand || catLabel} ·{' '}
                {p.presentations.map((pr) => `${pr.label} (x${pr.units})`).join(' / ')}
                {p.isReturnable ? ' · Retornable' : ''}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'costo',
      header: 'Costo',
      align: 'right',
      sortValue: (p) => p.unitCost,
      render: (p) => (
        <span className="font-mono tabular-nums text-[#52525B] dark:text-[#A1A1AA]">
          {formatUSD(p.unitCost)}
        </span>
      ),
    },
    {
      key: 'precios',
      header: 'Llevar / Local',
      align: 'right',
      sortValue: (p) => p.priceLocal,
      render: (p) => (
        <span className="font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
          {formatUSD(p.priceTakeaway)} / {formatUSD(p.priceLocal)}
        </span>
      ),
    },
    {
      key: 'margen',
      header: 'Margen (Local)',
      align: 'right',
      sortValue: (p) => computeMargin(p.unitCost, p.priceLocal).profitDollar,
      render: (p) => {
        const margin = computeMargin(p.unitCost, p.priceLocal);
        return (
          <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatUSD(margin.profitDollar)} ({margin.marginPercent}%)
          </span>
        );
      },
    },
    {
      key: 'iva',
      header: 'IVA',
      align: 'right',
      sortValue: (p) => p.taxRate,
      render: (p) => <span className="font-mono tabular-nums">{round2(p.taxRate * 100)}%</span>,
    },
    {
      key: 'stock',
      header: 'Stock base',
      align: 'right',
      sortValue: (p) => p.stockUnits,
      render: (p) => {
        const low = p.stockUnits <= p.minStockUnits;
        return (
          <span
            className={`inline-flex items-center gap-1 font-mono tabular-nums font-semibold ${
              low ? 'text-red-700 dark:text-red-400' : 'text-[#18181B] dark:text-[#FAFAFA]'
            }`}
          >
            {low && <AlertCircle className="w-3.5 h-3.5" />}
            {p.stockUnits} {p.unitLabel || 'u.'}
          </span>
        );
      },
    },
    {
      key: 'acciones',
      header: 'Acciones',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => {
              setRestockTarget(p);
              setRestockQty('12');
              setRestockReason('Reposición rápida');
            }}
            className="px-2.5 py-1 rounded-md border border-[#9A6B12]/40 dark:border-[#D4AF37]/40 bg-[#9A6B12]/10 dark:bg-[#D4AF37]/10 text-[#9A6B12] dark:text-[#F5D77F] text-xs font-semibold hover:bg-[#9A6B12]/20 dark:hover:bg-[#D4AF37]/20 inline-flex items-center gap-1"
            title="Sumar stock rápido (+1, Jaba x12, Jaba x24)"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            <span>+ Stock</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMermaTarget(p);
              setMermaQty('1');
              setMermaReason('Botella rota');
            }}
            className="px-2 py-1 rounded-md border border-black/10 dark:border-white/10 text-xs hover:bg-black/5 dark:hover:bg-white/5 inline-flex items-center gap-1"
          >
            <PackageMinus className="w-3.5 h-3.5" />
            <span>Merma</span>
          </button>
          <button
            type="button"
            onClick={() => openEditProduct(p)}
            className="px-2 py-1 rounded-md border border-black/10 dark:border-white/10 text-xs hover:bg-black/5 dark:hover:bg-white/5 inline-flex items-center gap-1"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Editar</span>
          </button>
          <button
            type="button"
            onClick={() => handleDeleteProduct(p)}
            aria-label={`Eliminar ${p.name}`}
            className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const kardexColumns: TableColumn<StockMovement>[] = [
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
      key: 'producto',
      header: 'Producto',
      sortValue: (m) => m.productName,
      render: (m) => <span className="font-medium">{m.productName}</span>,
    },
    {
      key: 'tipo',
      header: 'Tipo',
      sortValue: (m) => m.type,
      render: (m) => <span className="capitalize text-[#52525B] dark:text-[#A1A1AA]">{m.type}</span>,
    },
    {
      key: 'cantidad',
      header: 'Cantidad',
      align: 'right',
      sortValue: (m) => m.quantityDelta,
      render: (m) => (
        <span
          className={`font-mono tabular-nums font-semibold ${
            m.quantityDelta > 0
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-700 dark:text-red-400'
          }`}
        >
          {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
        </span>
      ),
    },
    {
      key: 'motivo',
      header: 'Motivo',
      render: (m) => <span className="text-[#52525B] dark:text-[#A1A1AA]">{m.reason}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display tracking-tight text-[#18181B] dark:text-[#FAFAFA]">
            Inventario, Stock y Mermas
          </h2>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
            Edita precios, costos, fotos, categorías, unidades de medida o elimina productos en tiempo real
          </p>
        </div>

        <button
          type="button"
          onClick={openNewProduct}
          className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nuevo Producto</span>
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="surface-card inline-flex items-center gap-1 p-1 rounded-xl overflow-x-auto max-w-full">
        {[
          { id: 'productos', label: `Productos (${state.products.length})` },
          { id: 'combos', label: `Combos (${state.combos.length})` },
          { id: 'categorias', label: `Categorías y Unidades (${categories.length})` },
          { id: 'kardex', label: 'Historial de Movimientos' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() =>
              setSubTab(t.id as 'productos' | 'combos' | 'categorias' | 'kardex')
            }
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
              subTab === t.id
                ? 'btn-primary'
                : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-[#F5D77F]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'productos' && (
        <DataTableShell
          rows={filteredProducts}
          columns={productColumns}
          rowKey={(p) => p.id}
          searchQuery={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar producto o SKU..."
          filterSlot={
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              aria-label="Filtrar por categoría"
              className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
            >
              <option value="all">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          }
          emptyTitle={
            state.products.length === 0
              ? 'Aún no has cargado productos en tu inventario'
              : 'No hay productos que coincidan con el filtro'
          }
          emptyDescription={
            state.products.length === 0
              ? 'Agrega tus cervezas, licores y bebidas con su costo, precios para llevar/local y foto.'
              : 'Intenta limpiando la búsqueda o eligiendo otra categoría.'
          }
          emptyAction={
            state.products.length === 0
              ? { label: 'Crear primer producto', onClick: openNewProduct }
              : undefined
          }
        />
      )}

      {subTab === 'combos' && (
        <CombosView state={state} onUpdateState={onUpdateState} embedded />
      )}

      {subTab === 'categorias' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Categories Management */}
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Tags className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
              <h3 className="text-sm font-semibold font-display">Categorías del Catálogo</h3>
            </div>
            <form onSubmit={handleSaveCategory} className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Ej. Cócteles, Piqueos, Licores Premium"
                className="flex-1 min-w-[160px] px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
                aria-label="Color categoría"
                className="w-10 h-9 rounded-md border border-[#E7E5E4] dark:border-[#27272A] cursor-pointer"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                {editingCat ? 'Actualizar' : 'Agregar'}
              </button>
              {editingCat && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setNewCatName('');
                  }}
                  className="px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs"
                >
                  Cancelar
                </button>
              )}
            </form>

            <div className="divide-y divide-[#E7E5E4] dark:divide-[#27272A]">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="font-medium">{cat.name}</span>
                    <span className="font-mono text-[11px] text-[#71717A]">{cat.id}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(cat);
                        setNewCatName(cat.name);
                        setNewCatColor(cat.color);
                      }}
                      className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                      aria-label={`Editar ${cat.name}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat)}
                      className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      aria-label={`Eliminar ${cat.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Units Management */}
          <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#9A3412] dark:text-[#D97706]" />
              <h3 className="text-sm font-semibold font-display">Unidades y Presentaciones</h3>
            </div>
            <form onSubmit={handleSaveUnit} className="grid grid-cols-12 gap-2">
              <input
                type="text"
                required
                value={newUnitName}
                onChange={(e) => setNewUnitName(e.target.value)}
                placeholder="Ej. Jaba x24"
                className="col-span-5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
              <input
                type="text"
                value={newUnitShort}
                onChange={(e) => setNewUnitShort(e.target.value)}
                placeholder="Abrev (j24)"
                className="col-span-3 px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              />
              <input
                type="number"
                min={1}
                value={newUnitQty}
                onChange={(e) => setNewUnitQty(e.target.value)}
                placeholder="Unid"
                className="col-span-2 px-2 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
              />
              <button
                type="submit"
                className="col-span-2 px-2.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                {editingUnit ? 'OK' : 'Crear'}
              </button>
            </form>

            <div className="divide-y divide-[#E7E5E4] dark:divide-[#27272A]">
              {units.map((u) => (
                <div
                  key={u.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-medium">{u.name}</span>{' '}
                    <span className="text-[#71717A] font-mono">
                      ({u.shortLabel} · x{u.defaultUnits})
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUnit(u);
                        setNewUnitName(u.name);
                        setNewUnitShort(u.shortLabel);
                        setNewUnitQty(String(u.defaultUnits));
                      }}
                      className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                      aria-label={`Editar ${u.name}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteUnit(u)}
                      className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      aria-label={`Eliminar ${u.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'kardex' && (
        <DataTableShell
          rows={filteredKardex}
          columns={kardexColumns}
          rowKey={(m) => m.id}
          searchQuery={kardexSearch}
          onSearchChange={setKardexSearch}
          searchPlaceholder="Buscar movimiento por producto o motivo..."
          defaultSort={{ key: 'fecha', dir: 'desc' }}
          emptyTitle="Aún no hay movimientos de stock registrados"
          emptyDescription="Las compras, ventas, combos y mermas aparecen aquí automáticamente."
        />
      )}

      {/* Product Create/Edit Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <h3 className="text-base font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
                {editingProduct ? `Editar · ${editingProduct.name}` : 'Nuevo Producto'}
              </h3>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-md text-[#71717A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ImagePickerField
              label="Foto del producto (opcional)"
              kind="product"
              mediaId={pMediaId}
              imageUrl={pImageUrl}
              onChange={(next) => {
                setPMediaId(next.mediaId);
                setPImageUrl(next.imageUrl);
              }}
              compact
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Nombre del producto *
                </label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Ej. Cerveza Pilsener 600ml"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Marca
                </label>
                <input
                  type="text"
                  value={pBrand}
                  onChange={(e) => setPBrand(e.target.value)}
                  placeholder="Ej. Pilsener"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  SKU / Código de Barras
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={pSku}
                    onChange={(e) => setPSku(e.target.value)}
                    placeholder="Escanea o escribe SKU"
                    className="flex-1 min-w-0 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-white/10 bg-[#FAFAFA] dark:bg-[#0A0A0C] font-mono text-xs focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="px-2.5 py-2 rounded-md border border-[#9A6B12]/40 dark:border-[#D4AF37]/40 bg-[#9A6B12]/10 dark:bg-[#D4AF37]/10 text-[#9A6B12] dark:text-[#F5D77F] text-xs font-semibold inline-flex items-center gap-1 shrink-0 hover:bg-[#9A6B12]/20 dark:hover:bg-[#D4AF37]/20"
                  >
                    <ScanBarcode className="w-3.5 h-3.5" />
                    <span>Escanear</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Categoría
                </label>
                <select
                  value={pCat}
                  onChange={(e) => setPCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  {!categories.some((c) => c.id === pCat) && (
                    <option value={pCat}>{pCat}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Unidad base
                </label>
                <select
                  value={pUnitId}
                  onChange={(e) => setPUnitId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.shortLabel})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Subcategoría
                </label>
                <input
                  type="text"
                  value={pSubCat}
                  onChange={(e) => setPSubCat(e.target.value)}
                  placeholder="Nacional, Importada, Whisky..."
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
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
                  value={pUnitCost}
                  onChange={(e) => setPUnitCost(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Precio Para Llevar ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={pPriceTakeaway}
                  onChange={(e) => setPPriceTakeaway(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Precio Consumo Local ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={pPriceLocal}
                  onChange={(e) => setPPriceLocal(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  IVA (%) — 0 si exento
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={pTaxRatePct}
                  onChange={(e) => setPTaxRatePct(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Stock actual (unidades)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={pStock}
                  onChange={(e) => setPStock(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Stock mínimo alerta
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={pMinStock}
                  onChange={(e) => setPMinStock(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono tabular-nums text-xs focus:outline-none focus:border-[#9A3412]"
                />
              </div>

              <div className="sm:col-span-2 p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between text-xs">
                <span className="text-[#71717A] dark:text-[#A1A1AA]">
                  Margen estimado en consumo local:
                </span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatUSD(modalMarginPreview.profitDollar)} ({modalMarginPreview.marginPercent}%)
                </span>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Presentaciones (Nombre:Unidades separadas por coma)
                </label>
                <input
                  type="text"
                  value={pPresText}
                  onChange={(e) => setPPresText(e.target.value)}
                  placeholder="Unidad:1, Six-Pack:6, Jaba 12:12"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs font-mono focus:outline-none focus:border-[#9A3412]"
                />
              </div>

              <div className="sm:col-span-2 space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pReturnable}
                      onChange={(e) => {
                        setPReturnable(e.target.checked);
                        if (e.target.checked && !pContainerId && state.containers[0]) {
                          setPContainerId(state.containers[0].id);
                        }
                      }}
                      className="w-4 h-4 accent-[#9A3412]"
                    />
                    <span>Producto con envase retornable</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pActive}
                      onChange={(e) => setPActive(e.target.checked)}
                      className="w-4 h-4 accent-[#9A3412]"
                    />
                    <span>Activo en el POS</span>
                  </label>
                </div>
                {pReturnable &&
                  (state.containers.length === 0 ? (
                    <p className="text-xs text-[#9A3412] dark:text-[#D97706]">
                      Crea tus tipos de envase en Envases Retornables para vincular la garantía.
                    </p>
                  ) : (
                    <select
                      value={pContainerId}
                      onChange={(e) => setPContainerId(e.target.value)}
                      className="w-full sm:w-auto px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                    >
                      {state.containers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (Garantía {formatUSD(c.depositValue)})
                        </option>
                      ))}
                    </select>
                  ))}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
              >
                Guardar Producto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Merma Modal */}
      {mermaTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRegisterMerma}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-base font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
              Registrar Merma · {mermaTarget.name}
            </h3>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Unidades perdidas / rotas / cortesía
              </label>
              <input
                type="number"
                min={1}
                required
                value={mermaQty}
                onChange={(e) => setMermaQty(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs focus:outline-none focus:border-[#9A3412]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Motivo
              </label>
              <select
                value={mermaReason}
                onChange={(e) => setMermaReason(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs focus:outline-none focus:border-[#9A3412]"
              >
                <option value="Botella rota">Botella rota</option>
                <option value="Producto vencido">Producto vencido</option>
                <option value="Consumo interno">Consumo interno</option>
                <option value="Cortesía a cliente">Cortesía a cliente</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMermaTarget(null)}
                className="flex-1 py-2 rounded-md border border-black/10 dark:border-white/10 text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn-primary flex-1 py-2 rounded-md text-xs font-semibold"
              >
                Registrar Merma
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Restock (+ Stock) Modal */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleRegisterRestock}
            className="surface-card rounded-2xl max-w-md w-full p-5 space-y-4 border border-[#D4AF37]/30"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold font-display text-[#18181B] dark:text-[#F5D77F]">
                  + Sumar Stock Rápido
                </h3>
                <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
                  {restockTarget.name} · Stock actual:{' '}
                  <strong className="font-mono tabular-nums text-[#18181B] dark:text-white">
                    {restockTarget.stockUnits} {restockTarget.unitLabel || 'u.'}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                aria-label="Cerrar"
                className="p-1.5 rounded-lg text-[#71717A] hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#71717A] dark:text-[#A1A1AA]">
                Accesos rápidos (1 toque)
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { qty: 1, label: '+1 u.' },
                  { qty: 12, label: '+12 Jaba' },
                  { qty: 24, label: '+24 Jaba' },
                ].map((preset) => (
                  <button
                    key={preset.qty}
                    type="button"
                    onClick={() =>
                      applyQuickRestock(restockTarget, preset.qty, restockReason)
                    }
                    className="btn-primary py-2.5 px-2 rounded-xl text-xs font-bold font-mono tabular-nums"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Otra cantidad
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-[#FAFAFA] dark:bg-[#0A0A0C] font-mono text-sm focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Motivo / Nota
                </label>
                <input
                  type="text"
                  value={restockReason}
                  onChange={(e) => setRestockReason(e.target.value)}
                  placeholder="Compra distribuidor"
                  className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-[#FAFAFA] dark:bg-[#0A0A0C] text-xs focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="flex-1 py-2.5 rounded-xl border border-black/10 dark:border-white/10 text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn-primary flex-1 py-2.5 rounded-xl text-xs font-semibold"
              >
                Sumar +{Number(restockQty) || 0} {restockTarget.unitLabel || 'u.'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Barcode Scanner Modal for SKU */}
      {scannerOpen && (
        <BarcodeScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={(code) => {
            setPSku(code.trim());
            setScannerOpen(false);
            showToast(`Código escaneado: ${code.trim()}`, 'success');
          }}
        />
      )}
    </div>
  );
}
