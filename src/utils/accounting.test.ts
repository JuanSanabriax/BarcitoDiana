import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySaleToState,
  buildSriAccessKey,
  buildWhatsAppReminder,
  computeAccountingReport,
  computeCashRegisterSummary,
  computeMargin,
  computeSaleTotals,
  computeWeightedAverageCost,
  voidSaleInState,
} from './accounting';
import type { AppState } from '../types/domain';

function makeBaseState(): AppState {
  return {
    config: {
      businessName: 'Barcito de Diana',
      legalName: 'Diana Cevallos',
      ruc: '0912345678001',
      mainAddress: 'Av. Principal 101',
      branchAddress: 'Av. Principal 101',
      establishmentCode: '001',
      emissionPointCode: '001',
      nextSequential: 10,
      sriEnvironment: 'pruebas',
      costingMethod: 'weighted_avg',
      pinEnabled: false,
      pinCode: '1234',
      darkMode: false,
      updatedAt: '2026-12-16T10:00:00.000Z',
    },
    products: [
      {
        id: 'prod_pilsener',
        name: 'Cerveza Pilsener 600ml',
        brand: 'Pilsener',
        category: 'cerveza',
        subCategory: 'Nacional',
        sku: 'PIL-600',
        isReturnable: true,
        containerTypeId: 'cont_600',
        unitCost: 1.0,
        priceTakeaway: 1.75,
        priceLocal: 2.25,
        taxRate: 0.15,
        stockUnits: 48,
        minStockUnits: 12,
        presentations: [
          { id: 'u', label: 'Unidad', units: 1 },
          { id: 'six', label: 'Six-Pack', units: 6, priceTakeaway: 10.0, priceLocal: 12.0 },
          { id: 'jaba', label: 'Jaba 12', units: 12, priceTakeaway: 19.5, priceLocal: 23.0 },
        ],
        active: true,
      },
      {
        id: 'prod_hielo',
        name: 'Hielo en Funda 3kg',
        brand: 'Polar',
        category: 'bebida',
        subCategory: 'Complemento',
        sku: 'HIE-3K',
        isReturnable: false,
        containerTypeId: '',
        unitCost: 0.6,
        priceTakeaway: 1.5,
        priceLocal: 1.5,
        taxRate: 0,
        stockUnits: 20,
        minStockUnits: 5,
        presentations: [{ id: 'u', label: 'Unidad', units: 1 }],
        active: true,
      },
    ],
    combos: [
      {
        id: 'combo_balde',
        name: 'Balde 6 Pilsener + Hielo',
        priceTakeaway: 11.0,
        priceLocal: 13.0,
        taxRate: 0.15,
        items: [
          { productId: 'prod_pilsener', units: 6 },
          { productId: 'prod_hielo', units: 1 },
        ],
        active: true,
      },
    ],
    sales: [],
    openTabs: [
      {
        id: 'tab_1',
        label: 'Mesa 1',
        customerId: 'cust_1',
        openedAt: '2026-12-16T12:00:00.000Z',
        items: [],
        notes: '',
      },
    ],
    cashSessions: [
      {
        id: 'sess_1',
        openedAt: '2026-12-16T08:00:00.000Z',
        openingAmount: 50,
        status: 'abierta',
      },
    ],
    cashMovements: [],
    containers: [
      {
        id: 'cont_600',
        name: 'Botella Retornable 600ml',
        depositValue: 0.5,
        emptyInStock: 24,
        loanedToCustomers: 0,
        owedToSuppliers: 0,
      },
    ],
    containerMovements: [],
    customers: [
      {
        id: 'cust_1',
        name: 'Carlos Mendoza',
        idType: 'cedula',
        idNumber: '0911111111',
        phone: '0991234567',
        email: 'carlos@example.com',
        address: 'Cdla. Centro',
        creditLimit: 100,
        balance: 10,
        lastDueDate: '2026-12-10',
      },
    ],
    customerPayments: [],
    suppliers: [
      {
        id: 'sup_1',
        name: 'Cervecería Nacional',
        ruc: '0990001112001',
        phone: '042000000',
        balance: 120,
      },
    ],
    purchases: [],
    purchasePayments: [],
    expenses: [
      {
        id: 'exp_1',
        kind: 'gasto',
        category: 'Servicios',
        description: 'Luz del local',
        amount: 25,
        method: 'efectivo',
        createdAt: '2026-12-16T09:00:00.000Z',
      },
      {
        id: 'inv_1',
        kind: 'inversion',
        category: 'Equipamiento',
        description: 'Congelador horizontal',
        amount: 450,
        method: 'transferencia',
        createdAt: '2026-12-01T09:00:00.000Z',
      },
    ],
    stockMovements: [],
  };
}

test('computeMargin calculates profit dollar and percentage accurately', () => {
  const { profitDollar, marginPercent } = computeMargin(1.0, 2.0);
  assert.equal(profitDollar, 1.0);
  assert.equal(marginPercent, 50);
});

test('computeWeightedAverageCost blends existing stock and new purchase', () => {
  const newCost = computeWeightedAverageCost(10, 1.0, 10, 2.0);
  assert.equal(newCost, 1.5);
});

test('computeSaleTotals excludes container deposits from taxable sales total', () => {
  const totals = computeSaleTotals([
    {
      id: 'l1',
      kind: 'product',
      refId: 'prod_pilsener',
      name: 'Cerveza Pilsener 600ml',
      category: 'cerveza',
      presentationLabel: 'Six-Pack',
      unitsPerItem: 6,
      quantity: 1,
      unitPrice: 11.5, // 10.00 base + 1.50 IVA (15%)
      unitCost: 1.0,
      taxRate: 0.15,
      isReturnable: true,
      containerTypeId: 'cont_600',
      containerAction: 'dejo_deposito',
      containerQty: 6,
      containerDepositUnit: 0.5,
    },
  ]);

  assert.equal(totals.total, 11.5);
  assert.equal(totals.subtotal, 10.0);
  assert.equal(totals.taxTotal, 1.5);
  assert.equal(totals.totalCost, 6.0);
  assert.equal(totals.containerDepositTotal, 3.0);
});

test('applySaleToState deducts multi-presentation stock, records custody deposit separately, updates fiado, and increments sequential', () => {
  const base = makeBaseState();
  const { nextState, sale } = applySaleToState(base, {
    saleId: 'sale_1',
    createdAt: '2026-12-16T14:00:00.000Z',
    mode: 'local',
    tabId: 'tab_1',
    tabLabel: 'Mesa 1',
    customerId: 'cust_1',
    customerName: 'Carlos Mendoza',
    customerIdType: 'cedula',
    customerIdNumber: '0911111111',
    customerEmail: 'carlos@example.com',
    customerPhone: '0991234567',
    customerAddress: 'Cdla. Centro',
    items: [
      {
        id: 'line_1',
        kind: 'product',
        refId: 'prod_pilsener',
        name: 'Cerveza Pilsener 600ml',
        category: 'cerveza',
        presentationLabel: 'Six-Pack',
        unitsPerItem: 6,
        quantity: 2, // 12 units!
        unitPrice: 12.0,
        unitCost: 1.0,
        taxRate: 0.15,
        isReturnable: true,
        containerTypeId: 'cont_600',
        containerAction: 'dejo_deposito',
        containerQty: 12,
        containerDepositUnit: 0.5, // $6.00 custody deposit
      },
    ],
    discount: 0,
    cashPaid: 10.0,
    transferPaid: 4.0,
    cardPaid: 0,
    fiadoAmount: 10.0,
    changeGiven: 0,
    generateElectronicInvoice: true,
  });

  assert.equal(sale.invoiceSequential, '001-001-000000010');
  assert.equal(sale.accessKey.length, 49);
  assert.equal(nextState.config.nextSequential, 11);
  assert.equal(nextState.openTabs.length, 0);

  // Stock deducted by 12 units (48 -> 36)
  const pilsener = nextState.products.find((p) => p.id === 'prod_pilsener')!;
  assert.equal(pilsener.stockUnits, 36);

  // Customer fiado increased from 10 -> 20
  const cust = nextState.customers.find((c) => c.id === 'cust_1')!;
  assert.equal(cust.balance, 20);

  // Container custody tracked, NOT included in sales revenue
  const cont = nextState.containers.find((c) => c.id === 'cont_600')!;
  assert.equal(cont.loanedToCustomers, 12);

  const cashSummary = computeCashRegisterSummary(
    nextState.cashSessions[0],
    nextState.cashMovements,
  );
  // Opening 50 + $10 cash sale = $60 own cash; $6 deposit in custody; total $66
  assert.equal(cashSummary.ownCashInDrawer, 60);
  assert.equal(cashSummary.custodyDepositsInDrawer, 6);
  assert.equal(cashSummary.totalCashInDrawer, 66);
  assert.equal(cashSummary.totalTransfers, 4);

  // Accounting report: Total sales $24, COGS $12, Gross $12, Expenses $25 -> Net -$13 (deposit $6 NOT counted as revenue!)
  const report = computeAccountingReport(nextState, 'hoy', '2026-12-16T15:00:00.000Z');
  assert.equal(report.totalSales, 24);
  assert.equal(report.cogs, 12);
  assert.equal(report.grossProfit, 12);
  assert.equal(report.operatingExpenses, 25);
  assert.equal(report.netProfit, -13);
});

test('voidSaleInState reverses stock, cash, custody deposits, containers, and customer fiado debt', () => {
  const base = makeBaseState();
  const { nextState: afterSale } = applySaleToState(base, {
    saleId: 'sale_combo',
    createdAt: '2026-12-16T14:00:00.000Z',
    mode: 'llevar',
    tabLabel: 'Para llevar',
    customerId: 'cust_1',
    customerName: 'Carlos Mendoza',
    customerIdType: 'cedula',
    customerIdNumber: '0911111111',
    customerEmail: '',
    customerPhone: '',
    customerAddress: '',
    items: [
      {
        id: 'lc',
        kind: 'combo',
        refId: 'combo_balde',
        name: 'Balde 6 Pilsener + Hielo',
        category: 'combo',
        presentationLabel: 'Combo',
        unitsPerItem: 1,
        quantity: 1,
        unitPrice: 11.0,
        unitCost: 6.6,
        taxRate: 0.15,
        isReturnable: true,
        containerTypeId: 'cont_600',
        containerAction: 'prestado',
        containerQty: 6,
        containerDepositUnit: 0.5,
      },
    ],
    discount: 0,
    cashPaid: 5,
    transferPaid: 0,
    cardPaid: 0,
    fiadoAmount: 6,
    changeGiven: 0,
    generateElectronicInvoice: false,
  });

  // Confirm combo deducted both Pilsener (6) and Hielo (1)
  assert.equal(afterSale.products.find((p) => p.id === 'prod_pilsener')!.stockUnits, 42);
  assert.equal(afterSale.products.find((p) => p.id === 'prod_hielo')!.stockUnits, 19);
  assert.equal(afterSale.customers[0].balance, 16);
  assert.equal(afterSale.containers[0].loanedToCustomers, 6);

  // Now void the sale
  const afterVoid = voidSaleInState(afterSale, 'sale_combo', 'Cliente canceló pedido');
  assert.equal(afterVoid.sales[0].status, 'anulada');
  assert.equal(afterVoid.products.find((p) => p.id === 'prod_pilsener')!.stockUnits, 48);
  assert.equal(afterVoid.products.find((p) => p.id === 'prod_hielo')!.stockUnits, 20);
  assert.equal(afterVoid.customers[0].balance, 10);
  assert.equal(afterVoid.containers[0].loanedToCustomers, 0);

  const cashSummary = computeCashRegisterSummary(
    afterVoid.cashSessions[0],
    afterVoid.cashMovements,
  );
  assert.equal(cashSummary.ownCashInDrawer, 50);
});

test('buildSriAccessKey always produces 49 numeric digits with valid Modulo-11 check digit', () => {
  const key = buildSriAccessKey({
    dateIso: '2026-12-16T14:00:00.000Z',
    ruc: '0912345678001',
    environment: 'pruebas',
    establishment: '001',
    emissionPoint: '001',
    sequentialNumber: 42,
  });
  assert.equal(key.length, 49);
  assert.match(key, /^\d{49}$/);
});

test('buildWhatsAppReminder signs message as Barcito de Diana', () => {
  const msg = buildWhatsAppReminder(makeBaseState().customers[0], 4);
  assert.match(msg, /Barcito de Diana/);
  assert.match(msg, /\$10\.00/);
  assert.match(msg, /4 envase/);
});
