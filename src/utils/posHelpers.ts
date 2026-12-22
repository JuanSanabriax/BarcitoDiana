import type { Product, RestaurantTable, SaleLineItem } from '../types/domain';

/**
 * Returns true if a table represents an active/open customer account
 * (either has items, has an assigned customer name, or is marked occupied/pending payment).
 */
export function isTableOpenForPos(table: RestaurantTable): boolean {
  return (
    table.items.length > 0 ||
    Boolean(table.customerName?.trim()) ||
    table.status === 'ocupada' ||
    table.status === 'por_cobrar'
  );
}

/**
 * Total unit count across all items in a table order.
 */
export function getTableItemCount(table: Pick<RestaurantTable, 'items'> | null | undefined): number {
  if (!table) return 0;
  return table.items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
}

/**
 * Quantity of a specific product or combo currently loaded in the given table.
 */
export function getProductQtyInTable(
  table: Pick<RestaurantTable, 'items'> | null | undefined,
  refId: string,
  kind: 'product' | 'combo' = 'product',
): number {
  if (!table) return 0;
  return table.items
    .filter((item) => item.kind === kind && item.refId === refId)
    .reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
}

/**
 * Base units of a product reserved across ALL open tables (direct line items + combos).
 */
export function getProductUnitsReservedInTables(
  productId: string,
  tables: RestaurantTable[],
  comboItemsMap: Map<string, Array<{ productId: string; units: number }>>,
): number {
  let reserved = 0;
  for (const t of tables) {
    for (const item of t.items) {
      if (item.kind === 'product' && item.refId === productId) {
        reserved += Math.max(0, item.unitsPerItem * item.quantity);
      } else if (item.kind === 'combo') {
        const parts = comboItemsMap.get(item.refId);
        if (parts) {
          for (const part of parts) {
            if (part.productId === productId) {
              reserved += Math.max(0, part.units * item.quantity);
            }
          }
        }
      }
    }
  }
  return reserved;
}

/**
 * Computes remaining sellable base units taking open tables into account
 * without mutating inventory until checkout runs applySaleToState.
 */
export function getRemainingStockUnits(
  product: Pick<Product, 'id' | 'stockUnits'>,
  reservedUnits: number,
): number {
  return Math.max(0, Math.round((product.stockUnits - reservedUnits) * 100) / 100);
}

/**
 * Formats elapsed time since a table was opened (e.g. "Ahora", "12 min", "1 h 05 min").
 */
export function formatElapsedTime(openedAtIso: string | undefined, nowMs: number = Date.now()): string {
  if (!openedAtIso) return 'Ahora';
  const startMs = new Date(openedAtIso).getTime();
  if (Number.isNaN(startMs)) return 'Ahora';
  const diffMin = Math.max(0, Math.floor((nowMs - startMs) / 60000));
  if (diffMin < 1) return 'Ahora';
  if (diffMin < 60) return `${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `${hours} h ${String(mins).padStart(2, '0')} min`;
}

/**
 * Formats opening time as local HH:MM (24h).
 */
export function formatOpenedClock(openedAtIso: string | undefined): string {
  if (!openedAtIso) return '--:--';
  const dt = new Date(openedAtIso);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

/**
 * Natural sort for active tables (most recently opened or occupied first? Keep predictable alphanumeric order).
 */
export function sortTablesNaturally(tables: RestaurantTable[]): RestaurantTable[] {
  return [...tables].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
}

/**
 * Checks whether a single product line addition respects live stock availability.
 */
export function canAddProductUnits(
  remainingStockUnits: number,
  unitsToAdd: number = 1,
): boolean {
  return remainingStockUnits >= unitsToAdd;
}

/**
 * Builds a clean plain-text summary for copying a Pre-cuenta.
 */
export function buildPreAccountText(params: {
  businessName: string;
  tableName: string;
  customerName: string;
  openedAt?: string;
  items: SaleLineItem[];
  subtotal: number;
  discount: number;
  total: number;
  formatMoney: (n: number) => string;
}): string {
  const lines = [
    `*${params.businessName}*`,
    'PRE-CUENTA (Sin validez tributaria)',
    `Mesa: ${params.tableName}`,
    `Cliente: ${params.customerName || 'Sin nombre'}`,
    params.openedAt ? `Apertura: ${formatOpenedClock(params.openedAt)}` : '',
    '---',
    ...params.items.map(
      (item) => `${item.quantity}x ${item.name} - ${params.formatMoney(item.unitPrice * item.quantity)}`,
    ),
    '---',
    `Subtotal: ${params.formatMoney(params.subtotal)}`,
    params.discount > 0 ? `Descuento: -${params.formatMoney(params.discount)}` : '',
    `*TOTAL: ${params.formatMoney(params.total)}*`,
  ];
  return lines.filter(Boolean).join('\n');
}
