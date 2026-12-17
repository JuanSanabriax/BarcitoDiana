import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Layers,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMediaUrl } from '../services/mediaStore';
import type { AppState, Combo, ComboItem } from '../types/domain';
import { appendAuditLog, computeMargin, formatUSD, round2 } from '../utils/accounting';
import { ImagePickerField } from './ImagePickerField';
import { useUiFeedback } from './ToastContext';

interface CombosViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  embedded?: boolean;
}

function ComboThumbnail({
  mediaId,
  imageUrl,
  name,
}: {
  mediaId?: string;
  imageUrl?: string;
  name: string;
}) {
  const src = useMediaUrl(mediaId, imageUrl);
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className="w-14 h-14 rounded-md object-cover border border-[#E7E5E4] dark:border-[#27272A] shrink-0 bg-[#FAFAFA] dark:bg-[#0C0C0E]"
      />
    );
  }
  return (
    <div className="w-14 h-14 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] flex items-center justify-center shrink-0">
      <Layers className="w-5 h-5 text-[#9A3412] dark:text-[#D97706]" />
    </div>
  );
}

export function CombosView({ state, onUpdateState, embedded = false }: CombosViewProps) {
  const { showToast, confirm } = useUiFeedback();
  const [search, setSearch] = useState('');
  const [showOnlyActive, setShowOnlyActive] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCombo, setEditingCombo] = useState<Combo | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Promoción');
  const [description, setDescription] = useState('');
  const [priceTakeaway, setPriceTakeaway] = useState('');
  const [priceLocal, setPriceLocal] = useState('');
  const [taxRatePct, setTaxRatePct] = useState('');
  const [mediaId, setMediaId] = useState<string | undefined>(undefined);
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [active, setActive] = useState(true);
  const [items, setItems] = useState<ComboItem[]>([]);

  const defaultTaxPctString =
    state.config.defaultTaxRate !== null
      ? String(round2(state.config.defaultTaxRate * 100))
      : '0';

  const openCreate = () => {
    setEditingCombo(null);
    setName('');
    setCategory('Promoción');
    setDescription('');
    setPriceTakeaway('');
    setPriceLocal('');
    setTaxRatePct(defaultTaxPctString);
    setMediaId(undefined);
    setImageUrl(undefined);
    setActive(true);
    setItems(state.products[0] ? [{ productId: state.products[0].id, units: 1 }] : []);
    setModalOpen(true);
  };

  const openEdit = (combo: Combo) => {
    setEditingCombo(combo);
    setName(combo.name);
    setCategory(combo.category || 'Promoción');
    setDescription(combo.description || '');
    setPriceTakeaway(String(combo.priceTakeaway));
    setPriceLocal(String(combo.priceLocal));
    setTaxRatePct(String(round2(combo.taxRate * 100)));
    setMediaId(combo.mediaId);
    setImageUrl(combo.imageUrl);
    setActive(combo.active);
    setItems(
      combo.items.length > 0
        ? combo.items.map((i) => ({ ...i }))
        : state.products[0]
          ? [{ productId: state.products[0].id, units: 1 }]
          : [],
    );
    setModalOpen(true);
  };

  const computeComboCost = (comboItems: ComboItem[]): number =>
    round2(
      comboItems.reduce((acc, ci) => {
        const prod = state.products.find((p) => p.id === ci.productId);
        return acc + (prod ? prod.unitCost * ci.units : 0);
      }, 0),
    );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter((i) => i.productId && i.units > 0);
    if (!name.trim()) {
      showToast('Ingresa un nombre para el combo', 'warning');
      return;
    }
    if (validItems.length === 0) {
      showToast('Agrega al menos un producto al combo', 'warning');
      return;
    }

    const taxPct = Math.max(0, Math.min(100, Number(taxRatePct) || 0));
    const payload: Combo = {
      id: editingCombo ? editingCombo.id : `combo_${Date.now()}`,
      name: name.trim(),
      category: category.trim() || 'Promoción',
      description: description.trim(),
      priceTakeaway: round2(Math.max(0, Number(priceTakeaway) || 0)),
      priceLocal: round2(Math.max(0, Number(priceLocal) || 0)),
      taxRate: round2(taxPct / 100),
      items: validItems,
      mediaId,
      imageUrl,
      active,
    };

    onUpdateState((prev) => {
      const exists = prev.combos.some((c) => c.id === payload.id);
      const nextCombos = exists
        ? prev.combos.map((c) => (c.id === payload.id ? payload : c))
        : [payload, ...prev.combos];
      return appendAuditLog(
        { ...prev, combos: nextCombos },
        {
          action: exists ? 'editar' : 'crear',
          entity: 'Combo',
          detail: `${exists ? 'Editado' : 'Creado'} combo "${payload.name}" (${formatUSD(payload.priceLocal)} local)`,
        },
      );
    });

    showToast(editingCombo ? 'Combo actualizado' : 'Combo creado', 'success');
    setModalOpen(false);
  };

  const handleDelete = async (combo: Combo) => {
    const ok = await confirm({
      title: `Eliminar combo "${combo.name}"`,
      message:
        'El combo se eliminará del catálogo y del POS. Las ventas históricas ya emitidas se mantendrán intactas.',
      confirmLabel: 'Eliminar combo',
      danger: true,
    });
    if (!ok) return;

    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          combos: prev.combos.filter((c) => c.id !== combo.id),
        },
        {
          action: 'eliminar',
          entity: 'Combo',
          detail: `Eliminado combo "${combo.name}"`,
        },
      ),
    );
    showToast(`Combo "${combo.name}" eliminado`, 'info');
  };

  const handleToggleActive = (combo: Combo) => {
    onUpdateState((prev) =>
      appendAuditLog(
        {
          ...prev,
          combos: prev.combos.map((c) =>
            c.id === combo.id ? { ...c, active: !c.active } : c,
          ),
        },
        {
          action: 'editar',
          entity: 'Combo',
          detail: `${combo.active ? 'Desactivado' : 'Activado'} combo "${combo.name}"`,
        },
      ),
    );
  };

  const filteredCombos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.combos.filter((c) => {
      if (showOnlyActive && !c.active) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
      );
    });
  }, [state.combos, search, showOnlyActive]);

  const modalEstimatedCost = computeComboCost(items);
  const modalLocalMargin = computeMargin(modalEstimatedCost, Number(priceLocal) || 0);

  return (
    <div className="space-y-6">
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold font-display text-[#18181B] dark:text-[#FAFAFA]">
              Combos y Promociones
            </h2>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
              Edita, actualiza precios, agrega fotos o elimina combos. Al vender en POS descuentan el stock real de cada producto incluido.
            </p>
          </div>
          <button
            type="button"
            disabled={state.products.length === 0}
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] dark:bg-[#B45309] dark:hover:bg-[#9A3412] disabled:opacity-40 text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo Combo</span>
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar combo..."
              className="pl-8 pr-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs w-64 focus:outline-none focus:border-[#9A3412]"
            />
          </div>
          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-white dark:bg-[#141416] text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={showOnlyActive}
              onChange={(e) => setShowOnlyActive(e.target.checked)}
              className="accent-[#9A3412]"
            />
            <span>Solo activos</span>
          </label>
        </div>

        {embedded && (
          <button
            type="button"
            disabled={state.products.length === 0}
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-40 text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo Combo</span>
          </button>
        )}
      </div>

      {/* Combos Grid */}
      {filteredCombos.length === 0 ? (
        <div className="bg-white dark:bg-[#141416] border border-dashed border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-10 text-center space-y-3">
          <Layers className="w-9 h-9 text-[#71717A]/40 mx-auto" />
          <p className="text-sm font-medium text-[#18181B] dark:text-[#FAFAFA]">
            {state.combos.length === 0
              ? 'No tienes combos creados'
              : 'Ningún combo coincide con tu búsqueda'}
          </p>
          <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Crea paquetes promocionales (ej. botella + colas + hielo) para vender con un solo toque en el POS.
          </p>
          {state.products.length > 0 && state.combos.length === 0 && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Crear primer combo</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCombos.map((combo) => {
            const cost = computeComboCost(combo.items);
            const marginLocal = computeMargin(cost, combo.priceLocal);
            return (
              <div
                key={combo.id}
                className={`bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg p-5 flex flex-col justify-between gap-4 transition-opacity ${
                  combo.active ? '' : 'opacity-65'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <ComboThumbnail
                      mediaId={combo.mediaId}
                      imageUrl={combo.imageUrl}
                      name={combo.name}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#71717A] dark:text-[#A1A1AA]">
                          {combo.category || 'Promoción'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(combo)}
                          className={`font-medium hover:underline ${
                            combo.active
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#71717A]'
                          }`}
                        >
                          {combo.active ? 'Activo' : 'Pausado'}
                        </button>
                      </div>
                      <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA] mt-1 truncate">
                        {combo.name}
                      </h3>
                      {combo.description && (
                        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] line-clamp-1">
                          {combo.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Prices & Cost Breakdown */}
                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] text-xs">
                    <div>
                      <p className="text-[10px] text-[#71717A] dark:text-[#A1A1AA]">Para Llevar</p>
                      <p className="font-mono tabular-nums font-semibold">
                        {formatUSD(combo.priceTakeaway)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#71717A] dark:text-[#A1A1AA]">En Local</p>
                      <p className="font-mono tabular-nums font-semibold text-[#9A3412] dark:text-[#D97706]">
                        {formatUSD(combo.priceLocal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#71717A] dark:text-[#A1A1AA]">Costo / Margen</p>
                      <p
                        className={`font-mono tabular-nums font-semibold ${
                          marginLocal.profitDollar >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {formatUSD(cost)} · {marginLocal.marginPercent}%
                      </p>
                    </div>
                  </div>

                  {/* Included Items */}
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                      Descuenta automáticamente del stock:
                    </p>
                    <ul className="text-xs space-y-1 text-[#52525B] dark:text-[#A1A1AA]">
                      {combo.items.map((ci, idx) => {
                        const prod = state.products.find((p) => p.id === ci.productId);
                        return (
                          <li key={idx} className="flex items-center justify-between gap-2">
                            <span className="truncate">
                              · {ci.units}x {prod?.name || 'Producto eliminado'}
                            </span>
                            {prod && (
                              <span className="text-[11px] font-mono tabular-nums text-[#71717A] shrink-0">
                                Stock: {prod.stockUnits}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-3 border-t border-[#E7E5E4] dark:border-[#27272A]">
                  <button
                    type="button"
                    onClick={() => openEdit(combo)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(combo)}
                    aria-label={`Eliminar combo ${combo.name}`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Combo Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
              <h3 className="text-base font-semibold font-display">
                {editingCombo ? `Editar Combo · ${editingCombo.name}` : 'Nuevo Combo'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar modal de combo"
                className="p-1.5 rounded-md hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ImagePickerField
              label="Foto del combo (opcional)"
              kind="combo"
              mediaId={mediaId}
              imageUrl={imageUrl}
              onChange={(next) => {
                setMediaId(next.mediaId);
                setImageUrl(next.imageUrl);
              }}
              compact
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Nombre del combo *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Botella Antioqueño + Cola + Hielo"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Categoría</label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Promoción, Botella, Cubeta..."
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Descripción breve</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Para Llevar ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={priceTakeaway}
                  onChange={(e) => setPriceTakeaway(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">En Local ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={priceLocal}
                  onChange={(e) => setPriceLocal(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">IVA (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={taxRatePct}
                  onChange={(e) => setTaxRatePct(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-sm focus:outline-none focus:border-[#9A3412]"
                />
              </div>
            </div>

            {/* Combo Ingredients */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Productos incluidos</span>
                <button
                  type="button"
                  onClick={() =>
                    state.products[0] &&
                    setItems((prev) => [
                      ...prev,
                      { productId: state.products[0].id, units: 1 },
                    ])
                  }
                  className="text-xs text-[#9A3412] dark:text-[#D97706] font-medium hover:underline"
                >
                  + Agregar producto
                </button>
              </div>

              <div className="space-y-2">
                {items.map((ci, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={ci.productId}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, k) =>
                            k === idx ? { ...x, productId: e.target.value } : x,
                          ),
                        )
                      }
                      className="flex-1 px-2.5 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
                    >
                      {state.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (Costo {formatUSD(p.unitCost)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={ci.units}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, k) =>
                            k === idx
                              ? { ...x, units: Math.max(1, Number(e.target.value) || 1) }
                              : x,
                          ),
                        )
                      }
                      aria-label="Cantidad del producto en combo"
                      className="w-16 px-2 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] font-mono text-xs text-center"
                    />
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() =>
                        setItems((prev) => prev.filter((_, k) => k !== idx))
                      }
                      aria-label="Quitar línea del combo"
                      className="p-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-red-700 dark:text-red-400 hover:bg-red-50 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-md bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between text-xs">
              <span className="text-[#71717A] dark:text-[#A1A1AA]">Costo insumos estimado:</span>
              <span className="font-mono tabular-nums font-semibold">
                {formatUSD(modalEstimatedCost)}{' '}
                <span className="text-emerald-700 dark:text-emerald-400">
                  (Margen local: {formatUSD(modalLocalMargin.profitDollar)} · {modalLocalMargin.marginPercent}%)
                </span>
              </span>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 accent-[#9A3412]"
              />
              <span>Combo activo y visible en el Punto de Venta</span>
            </label>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex-1 py-2 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{editingCombo ? 'Guardar Cambios' : 'Crear Combo'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
