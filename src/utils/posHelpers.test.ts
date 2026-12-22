import test from 'node:test';
import assert from 'node:assert/strict';
import type { RestaurantTable } from '../types/domain';
import {
  buildPreAccountText,
  canAddProductUnits,
  formatElapsedTime,
  formatOpenedClock,
  getProductQtyInTable,
  getProductUnitsReservedInTables,
  getRemainingStockUnits,
  getTableItemCount,
  isTableOpenForPos,
  sortTablesNaturally,
} from './posHelpers';

function makeTable(overrides: Partial<RestaurantTable> = {}): RestaurantTable {
  return {
    id: 'tbl_1',
    name: 'Mesa 1',
    zoneId: 'zone_salon',
    capacity: 4,
    status: 'libre',
    customerId: '',
    customerName: '',
    items: [],
    notes: '',
    ...overrides,
  };
}

test('isTableOpenForPos detects tables with customer name, items, or occupied status', () => {
  assert.equal(isTableOpenForPos(makeTable()), false);
  assert.equal(isTableOpenForPos(makeTable({ customerName: 'Ana Pérez' })), true);
  assert.equal(isTableOpenForPos(makeTable({ status: 'ocupada' })), true);
  assert.equal(
    isTableOpenForPos(
      makeTable({
        items: [
          {
            id: 'li1',
            kind: 'product',
            refId: 'p1',
            name: 'Corona',
            category: 'cerveza',
            presentationLabel: 'Unidad',
            unitsPerItem: 1,
            quantity: 2,
            unitPrice: 3,
            unitCost: 1.5,
            taxRate: 0,
            isReturnable: false,
            containerTypeId: '',
            containerAction: 'none',
            containerQty: 0,
            containerDepositUnit: 0,
          },
        ],
      }),
    ),
    true,
  );
});

test('getTableItemCount and getProductQtyInTable count quantities accurately', () => {
  const table = makeTable({
    items: [
      {
        id: 'li1',
        kind: 'product',
        refId: 'prod_corona',
        name: 'Corona',
        category: 'cerveza',
        presentationLabel: 'Unidad',
        unitsPerItem: 1,
        quantity: 3,
        unitPrice: 3,
        unitCost: 1.5,
        taxRate: 0,
        isReturnable: false,
        containerTypeId: '',
        containerAction: 'none',
        containerQty: 0,
        containerDepositUnit: 0,
      },
      {
        id: 'li2',
        kind: 'combo',
        refId: 'combo_7c',
        name: '7 Coronas',
        category: 'combo',
        presentationLabel: 'Combo',
        unitsPerItem: 1,
        quantity: 1,
        unitPrice: 20,
        unitCost: 10,
        taxRate: 0,
        isReturnable: false,
        containerTypeId: '',
        containerAction: 'none',
        containerQty: 0,
        containerDepositUnit: 0,
      },
    ],
  });

  assert.equal(getTableItemCount(table), 4);
  assert.equal(getProductQtyInTable(table, 'prod_corona', 'product'), 3);
  assert.equal(getProductQtyInTable(table, 'combo_7c', 'combo'), 1);
  assert.equal(getProductQtyInTable(table, 'prod_club', 'product'), 0);
});

test('getProductUnitsReservedInTables accounts for direct items and combos', () => {
  const tables: RestaurantTable[] = [
    makeTable({
      id: 't1',
      items: [
        {
          id: 'l1',
          kind: 'product',
          refId: 'prod_corona',
          name: 'Corona',
          category: 'cerveza',
          presentationLabel: 'Unidad',
          unitsPerItem: 1,
          quantity: 2,
          unitPrice: 3,
          unitCost: 1.5,
          taxRate: 0,
          isReturnable: false,
          containerTypeId: '',
          containerAction: 'none',
          containerQty: 0,
          containerDepositUnit: 0,
        },
        {
          id: 'l2',
          kind: 'combo',
          refId: 'combo_7',
          name: '7 Coronas',
          category: 'combo',
          presentationLabel: 'Combo',
          unitsPerItem: 1,
          quantity: 1,
          unitPrice: 20,
          unitCost: 10,
          taxRate: 0,
          isReturnable: false,
          containerTypeId: '',
          containerAction: 'none',
          containerQty: 0,
          containerDepositUnit: 0,
        },
      ],
    }),
  ];

  const comboMap = new Map([['combo_7', [{ productId: 'prod_corona', units: 7 }]]]);
  const reserved = getProductUnitsReservedInTables('prod_corona', tables, comboMap);
  assert.equal(reserved, 9);
  assert.equal(getRemainingStockUnits({ id: 'prod_corona', stockUnits: 10 }, reserved), 1);
  assert.equal(canAddProductUnits(1, 1), true);
  assert.equal(canAddProductUnits(0, 1), false);
});

test('formatElapsedTime formats human elapsed strings', () => {
  const base = Date.UTC(2026, 11, 21, 18, 0, 0);
  assert.equal(formatElapsedTime(undefined, base), 'Ahora');
  assert.equal(formatElapsedTime(new Date(base - 30_000).toISOString(), base), 'Ahora');
  assert.equal(formatElapsedTime(new Date(base - 14 * 60_000).toISOString(), base), '14 min');
  assert.equal(formatElapsedTime(new Date(base - 75 * 60_000).toISOString(), base), '1 h 15 min');
});

test('formatOpenedClock formats HH:MM safely', () => {
  assert.equal(formatOpenedClock(undefined), '--:--');
  assert.match(formatOpenedClock('2026-12-21T18:05:00.000Z'), /^\d{2}:\d{2}$/);
});

test('sortTablesNaturally orders Mesa 2 before Mesa 10', () => {
  const sorted = sortTablesNaturally([
    makeTable({ id: 'a', name: 'Mesa 10' }),
    makeTable({ id: 'b', name: 'Mesa 2' }),
    makeTable({ id: 'c', name: 'Barra' }),
  ]);
  assert.deepEqual(
    sorted.map((t) => t.name),
    ['Barra', 'Mesa 2', 'Mesa 10'],
  );
});

test('buildPreAccountText creates printable plain text summary', () => {
  const text = buildPreAccountText({
    businessName: 'Barcito de Diana',
    tableName: 'Mesa 4',
    customerName: 'Carlos Pérez',
    items: [
      {
        id: 'l1',
        kind: 'product',
        refId: 'p1',
        name: 'Cerveza Corona',
        category: 'cerveza',
        presentationLabel: 'Unidad',
        unitsPerItem: 1,
        quantity: 2,
        unitPrice: 3,
        unitCost: 1.5,
        taxRate: 0,
        isReturnable: false,
        containerTypeId: '',
        containerAction: 'none',
        containerQty: 0,
        containerDepositUnit: 0,
      },
    ],
    subtotal: 6,
    discount: 1,
    total: 5,
    formatMoney: (n) => `$${n.toFixed(2)}`,
  });
  assert.ok(text.includes('PRE-CUENTA'));
  assert.ok(text.includes('Carlos Pérez'));
  assert.ok(text.includes('2x Cerveza Corona - $6.00'));
  assert.ok(text.includes('Descuento: -$1.00'));
  assert.ok(text.includes('*TOTAL: $5.00*'));
});
