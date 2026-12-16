import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  History,
  Layers,
  Package,
  PackageMinus,
  Plus,
  Search,
} from 'lucide-react';
import type {
  AppState,
  Product,
  ProductCategory,
  ProductPresentation,
} from '../types/domain';
import {
  computeMargin,
  formatDateTime,
  formatUSD,
  round2,
} from '../utils/accounting';

interface InventoryViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

export function InventoryView({ state, onUpdateState }: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'productos' | 'combos' | 'kardex'>('productos');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ProductCategory>('all');

  // Product modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);

  // Merma modal
  const [mermaTarget, setMermaTarget] = useState<Product | null>(null);
  const [mermaQty, setMermaQty] = useState('1');
  const [mermaReason, setMermaReason] = useState('Botella rota');

  // Combo modal
  const [comboModalOpen, setComboModalOpen] = useState(false);
  const [comboName, setComboName] = useState('');
  const [comboPriceTakeaway, setComboPriceTakeaway] = useState('');
  const [comboPriceLocal, setComboPriceLocal] = useState('');
  const [comboTaxRatePct, setComboTaxRatePct] = useState('');
  const [comboItems, setComboItems] = useState<Array<{ productId: string; units: number }>>([]);

  // Form states for Product Modal (never prefilled with fake pricing)
  const [pName, setPName] = useState('');
  const [pBrand, setPBrand] = useState('');
  const [pCat, setPCat] = useState<ProductCategory>('cerveza');
  const [pSubCat, setPSubCat] = useState('');
  const [pSku, setPSku] = useState('');
  const [pReturnable, setPReturnable] = useState(false);
  const [pContainerId, setPContainerId] = useState('');
  const [pUnitCost, setPUnitCost] = useState('');
  const [pPriceTakeaway, setPPriceTakeaway] = useState('');
  const [pPriceLocal, setPPriceLocal] = useState('');
  const [pTaxRatePct, setPTaxRatePct] = useState('');
  const [pStock, setPStock] = useState('');
  const [pMinStock, setPMinStock] = useState('');
  const [pPresText, setPPresText] = useState('Unidad:1');

  const defaultTaxPctString =
    state.config.defaultTaxRate !== null
      ? String(round2(state.config.defaultTaxRate * 100))
      : '';

  const openNewProduct = () => {
    setEditingProduct(null);
    setPName('');
    setPBrand('');
    setPCat('cerveza');
    setPSubCat('');
    setPSku(`SKU-${Date.now().toString().slice(-5)}`);
    setPReturnable(false);
    setPContainerId(state.containers[0]?.id || '');
    setPUnitCost('');
    setPPriceTakeaway('');
    setPPriceLocal('');
    setPTaxRatePct(defaultTaxPctString);
    setPStock('');
    setPMinStock('');
    setPPresText('Unidad:1');
    setProductModalOpen(true);
  };

  const openEditProduct = (prod: Product) => {
    setEditingProduct(prod);
    setPName(prod.name);
    setPBrand(prod.brand);
    setPCat(prod.category);
    setPSubCat(prod.subCategory);
    setPSku(prod.sku);
    setPReturnable(prod.isReturnable);
    setPContainerId(prod.containerTypeId || state.containers[0]?.id || '');
    setPUnitCost(String(prod.unitCost));
    setPPriceTakeaway(String(prod.priceTakeaway));
    setPPriceLocal(String(prod.priceLocal));
    setPTaxRatePct(String(round2(prod.taxRate * 100)));
    setPStock(String(prod.stockUnits));
    setPMinStock(String(prod.minStockUnits));
    setPPresText(
      prod.presentations.map((pr) => `${pr.label}:${pr.units}`).join(', '),
    );
    setProductModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPres: ProductPresentation[] = pPresText
      .split(',')
      .map((chunk, idx) => {
        const [lbl, qtyRaw] = chunk.split(':').map((s) => s.trim());
        const units = Math.max(1, Number(qtyRaw) || 1);
        return {
          id: `pr_${idx}_${units}`,
          label: lbl || (units === 1 ? 'Unidad' : `Pack x${units}`),
          units,
        };
      })
      .filter((x) => x.label);

    const presentations =
      parsedPres.length > 0 ? parsedPres : [{ id: 'u', label: 'Unidad', units: 1 }];

    const taxPct = Math.max(0, Math.min(100, Number(pTaxRatePct) || 0));

    const payload: Product = {
      id: editingProduct ? editingProduct.id : `prod_${Date.now()}`,
      name: pName.trim(),
      brand: pBrand.trim(),
      category: pCat,
      subCategory: pSubCat.trim(),
      sku: pSku.trim(),
      isReturnable: pReturnable,
      containerTypeId: pReturnable ? pContainerId : '',
      unitCost: round2(Number(pUnitCost) || 0),
      priceTakeaway: round2(Number(pPriceTakeaway) || 0),
      priceLocal: round2(Number(pPriceLocal) || 0),
      taxRate: round2(taxPct / 100),
      stockUnits: Math.max(0, Number(pStock) || 0),
      minStockUnits: Math.max(0, Number(pMinStock) || 0),
      presentations,
      active: true,
    };

    onUpdateState((prev) => {
      const exists = prev.products.some((p) => p.id === payload.id);
      const nextProducts = exists
        ? prev.products.map((p) => (p.id === payload.id ? payload : p))
        : [payload, ...prev.products];
      return { ...prev, products: nextProducts };
    });
    setProductModalOpen(false);
  };

  const handleRegisterMerma = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mermaTarget) return;
    const qty = Math.max(1, Number(mermaQty) || 1);
    onUpdateState((prev) => ({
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
    }));
    setMermaTarget(null);
  };

  const handleCreateCombo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!comboName.trim() || comboItems.length === 0) return;
    const taxPct = Math.max(0, Math.min(100, Number(comboTaxRatePct) || 0));
    onUpdateState((prev) => ({
      ...prev,
      combos: [
        {
          id: `combo_${Date.now()}`,
          name: comboName.trim(),
          priceTakeaway: round2(Number(comboPriceTakeaway) || 0),
          priceLocal: round2(Number(comboPriceLocal) || 0),
          taxRate: round2(taxPct / 100),
          items: comboItems,
          active: true,
        },
        ...prev.combos,
      ],
    }));
    setComboModalOpen(false);
    setComboName('');
    setComboItems([]);
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [state.products, catFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Inventario, Stock y Mermas
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Control en unidades base, equivalencias por presentación, márgenes y ajustes por merma
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={state.products.length === 0}
            onClick={() => {
              setComboName('');
              setComboPriceTakeaway('');
              setComboPriceLocal('');
              setComboTaxRatePct(defaultTaxPctString);
              setComboItems(
                state.products[0] ? [{ productId: state.products[0].id, units: 1 }] : [],
              );
              setComboModalOpen(true);
            }}
            className="px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 whitespace-nowrap"
          >
            + Nuevo Combo
          </button>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Producto</span>
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
          {[
            { id: 'productos', label: `Productos (${state.products.length})` },
            { id: 'combos', label: `Combos (${state.combos.length})` },
            { id: 'kardex', label: 'Historial de Movimientos' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as 'productos' | 'combos' | 'kardex')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {subTab === 'productos' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar producto o SKU..."
                className="pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] text-xs"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | ProductCategory)}
              aria-label="Filtrar por categoría"
              className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] text-xs"
            >
              <option value="all">Todas las categorías</option>
              <option value="cerveza">Cervezas</option>
              <option value="licor">Otros Licores</option>
              <option value="bebida">Bebidas / Hielo</option>
            </select>
          </div>
        )}
      </div>

      {subTab === 'productos' && (
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
          {filteredProducts.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Package className="w-10 h-10 text-stone-300 dark:text-stone-700 mx-auto" />
              <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                {state.products.length === 0
                  ? 'Aún no has cargado productos en tu inventario'
                  : 'No hay productos que coincidan con el filtro'}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {state.products.length === 0
                  ? 'Agrega tus cervezas, licores y bebidas con su costo, precios para llevar/local y presentaciones.'
                  : 'Intenta limpiando la búsqueda o eligiendo otra categoría.'}
              </p>
              {state.products.length === 0 && (
                <button
                  type="button"
                  onClick={openNewProduct}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Crear primer producto</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 dark:text-stone-400 border-b border-stone-200 dark:border-stone-800">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Producto</th>
                    <th className="text-right px-4 py-3 font-medium">Costo</th>
                    <th className="text-right px-4 py-3 font-medium">Llevar / Local</th>
                    <th className="text-right px-4 py-3 font-medium">Margen (Llevar)</th>
                    <th className="text-right px-4 py-3 font-medium">IVA</th>
                    <th className="text-right px-4 py-3 font-medium">Stock base</th>
                    <th className="text-right px-4 py-3 font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {filteredProducts.map((p) => {
                    const margin = computeMargin(p.unitCost, p.priceTakeaway);
                    const low = p.stockUnits <= p.minStockUnits;
                    return (
                      <tr key={p.id} className="hover:bg-stone-50/50 dark:hover:bg-stone-800/30">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-stone-900 dark:text-stone-100 text-xs">
                            {p.name}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400">
                            {p.sku} · {p.brand || p.category} · {p.presentations.map((pr) => `${pr.label} (x${pr.units})`).join(' / ')}
                            {p.isReturnable ? ' · Retornable' : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                          {formatUSD(p.unitCost)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                          {formatUSD(p.priceTakeaway)} / {formatUSD(p.priceLocal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-green-700 dark:text-green-400">
                          {formatUSD(margin.profitDollar)} ({margin.marginPercent}%)
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                          {round2(p.taxRate * 100)}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              low
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-stone-900 dark:text-stone-100'
                            }`}
                          >
                            {low && <AlertCircle className="w-3.5 h-3.5" />}
                            {p.stockUnits} u.
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              setMermaTarget(p);
                              setMermaQty('1');
                              setMermaReason('Botella rota');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1"
                          >
                            <PackageMinus className="w-3.5 h-3.5" />
                            <span>Merma</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs hover:bg-stone-100 dark:hover:bg-stone-800"
                          >
                            Editar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'combos' && (
        state.combos.length === 0 ? (
          <div className="bg-white dark:bg-[#1C1917] border border-dashed border-stone-300 dark:border-stone-700 rounded-2xl p-10 text-center space-y-2">
            <Layers className="w-9 h-9 text-stone-300 dark:text-stone-700 mx-auto" />
            <p className="text-sm font-semibold">No tienes combos creados</p>
            <p className="text-xs text-stone-500">
              Crea paquetes promocionales (ej. botella + cola + hielo) una vez hayas registrado productos.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {state.combos.map((combo) => (
              <div
                key={combo.id}
                className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold font-display flex items-center gap-2">
                    <Layers className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                    <span>{combo.name}</span>
                  </h3>
                  <span className="font-mono text-xs font-bold">
                    {formatUSD(combo.priceTakeaway)} / {formatUSD(combo.priceLocal)}
                  </span>
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Descuenta automáticamente:
                </p>
                <ul className="text-xs space-y-1 text-stone-700 dark:text-stone-300">
                  {combo.items.map((ci, idx) => {
                    const p = state.products.find((pr) => pr.id === ci.productId);
                    return (
                      <li key={idx}>
                        · {ci.units}x {p?.name || ci.productId}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )
      )}

      {subTab === 'kardex' && (
        <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center gap-2">
            <History className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-base font-semibold font-display">
              Kardex de Movimientos de Inventario
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 border-b border-stone-200 dark:border-stone-800">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Fecha</th>
                  <th className="text-left px-4 py-3 font-medium">Producto</th>
                  <th className="text-left px-4 py-3 font-medium">Tipo</th>
                  <th className="text-right px-4 py-3 font-medium">Cantidad</th>
                  <th className="text-left px-4 py-3 font-medium">Motivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
                {state.stockMovements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-stone-500">
                      Aún no hay movimientos de stock registrados.
                    </td>
                  </tr>
                ) : (
                  state.stockMovements.slice(0, 50).map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                        {formatDateTime(m.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium">{m.productName}</td>
                      <td className="px-4 py-3 capitalize">{m.type}</td>
                      <td
                        className={`px-4 py-3 text-right font-mono tabular-nums font-bold ${
                          m.quantityDelta > 0
                            ? 'text-green-700 dark:text-green-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="px-4 py-3 text-stone-600 dark:text-stone-400">{m.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Product Create/Edit Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">
              {editingProduct ? 'Editar Producto' : 'Nuevo Producto'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Nombre del producto</label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Ej. Cerveza Pilsener 600ml"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Marca</label>
                <input
                  type="text"
                  value={pBrand}
                  onChange={(e) => setPBrand(e.target.value)}
                  placeholder="Ej. Pilsener"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">SKU / Código</label>
                <input
                  type="text"
                  value={pSku}
                  onChange={(e) => setPSku(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Categoría</label>
                <select
                  value={pCat}
                  onChange={(e) => setPCat(e.target.value as ProductCategory)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                >
                  <option value="cerveza">Cerveza</option>
                  <option value="licor">Otro Licor</option>
                  <option value="bebida">Bebida / Complemento</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Subcategoría</label>
                <input
                  type="text"
                  value={pSubCat}
                  onChange={(e) => setPSubCat(e.target.value)}
                  placeholder="Nacional, Importada, Whisky..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Costo unitario ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={pUnitCost}
                  onChange={(e) => setPUnitCost(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">IVA (%) — vacío o 0 si exento</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={pTaxRatePct}
                  onChange={(e) => setPTaxRatePct(e.target.value)}
                  placeholder="Ej. 15 ó 0"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Precio Para Llevar ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={pPriceTakeaway}
                  onChange={(e) => setPPriceTakeaway(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Precio Consumo Local ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={pPriceLocal}
                  onChange={(e) => setPPriceLocal(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Stock actual (unidades base)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={pStock}
                  onChange={(e) => setPStock(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Stock mínimo alerta</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={pMinStock}
                  onChange={(e) => setPMinStock(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">
                  Equivalencias por presentación (Nombre:Unidades separadas por coma)
                </label>
                <input
                  type="text"
                  value={pPresText}
                  onChange={(e) => setPPresText(e.target.value)}
                  placeholder="Unidad:1, Six-Pack:6, Jaba 12:12"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2 space-y-2 pt-1">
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
                    className="w-4 h-4 accent-amber-700"
                  />
                  <span>Producto con envase retornable</span>
                </label>
                {pReturnable &&
                  (state.containers.length === 0 ? (
                    <p className="text-xs text-amber-700 dark:text-amber-400">
                      Aún no tienes tipos de envase registrados. Créalos en el módulo Envases Retornables para vincular la garantía.
                    </p>
                  ) : (
                    <select
                      value={pContainerId}
                      onChange={(e) => setPContainerId(e.target.value)}
                      className="w-full sm:w-auto px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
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
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
              >
                Guardar Producto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Merma Modal */}
      {mermaTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleRegisterMerma}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">
              Registrar Merma · {mermaTarget.name}
            </h3>
            <div>
              <label className="block text-xs font-medium mb-1">
                Unidades perdidas / rotas / cortesía
              </label>
              <input
                type="number"
                min={1}
                required
                value={mermaQty}
                onChange={(e) => setMermaQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Motivo</label>
              <select
                value={mermaReason}
                onChange={(e) => setMermaReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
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
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
              >
                Registrar Merma
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Combo Modal */}
      {comboModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCombo}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-lg font-bold font-display">Nuevo Combo</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Nombre del combo</label>
              <input
                type="text"
                required
                value={comboName}
                onChange={(e) => setComboName(e.target.value)}
                placeholder="Ej. Botella Whisky + Cola + Hielo"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Llevar ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={comboPriceTakeaway}
                  onChange={(e) => setComboPriceTakeaway(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Local ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={comboPriceLocal}
                  onChange={(e) => setComboPriceLocal(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">IVA (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={comboTaxRatePct}
                  onChange={(e) => setComboTaxRatePct(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Productos incluidos</span>
                <button
                  type="button"
                  onClick={() =>
                    state.products[0] &&
                    setComboItems((prev) => [
                      ...prev,
                      { productId: state.products[0].id, units: 1 },
                    ])
                  }
                  className="text-xs text-amber-700 dark:text-amber-400 font-semibold"
                >
                  + Agregar línea
                </button>
              </div>
              {comboItems.map((ci, idx) => (
                <div key={idx} className="flex gap-2">
                  <select
                    value={ci.productId}
                    onChange={(e) =>
                      setComboItems((prev) =>
                        prev.map((x, k) =>
                          k === idx ? { ...x, productId: e.target.value } : x,
                        ),
                      )
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
                  >
                    {state.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={ci.units}
                    onChange={(e) =>
                      setComboItems((prev) =>
                        prev.map((x, k) =>
                          k === idx ? { ...x, units: Math.max(1, Number(e.target.value) || 1) } : x,
                        ),
                      )
                    }
                    className="w-16 px-2 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setComboModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
              >
                Crear Combo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
