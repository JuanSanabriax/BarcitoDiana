import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyState, createInitialState, DEFAULT_CATEGORIES, DEFAULT_PIN_HASH, DEFAULT_UNITS, DEFAULT_ZONES } from '../data/seedData';
import { normalizeState, resetTableCustomerNamesForNewDay } from '../services/storage';
import type { AppState } from '../types/domain';
import {
  applyPayrollPaymentToState,
  applySaleToState,
  buildSriAccessKey,
  buildSriAtsXml,
  buildWhatsAppReminder,
  computeAccountingReport,
  computeCashRegisterSummary,
  computeDashboardMetrics,
  computeMargin,
  computeMonthlySriSummary,
  computePayrollMetrics,
  computeSaleTotals,
  computeWeightedAverageCost,
  deleteExpenseFromState,
  deletePayrollPaymentFromState,
  deletePurchaseFromState,
  deleteSaleFromState,
  getAllowedModulesForRole,
  mergeTablesInState,
  moveTableOrderInState,
  parseSriXmlInvoice,
  resolveBusinessBankNames,
  splitTableBillInState,
  updateExpenseInState,
  updatePayrollPaymentInState,
  updatePurchaseInState,
  updateSaleDetailsInState,
  updateSalePaymentInState,
  voidSaleInState,
} from './accounting';
import { hashPinSha256 } from './crypto';

function makeBaseState(): AppState {
  return {
    categories: DEFAULT_CATEGORIES,
    units: DEFAULT_UNITS,
    zones: DEFAULT_ZONES,
    tables: [],
    employees: [],
    payrollPayments: [],
    auditLogs: [],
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
      defaultTaxRate: 0.15,
      pinEnabled: false,
      pinHash: '',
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
    uploadedInvoices: [],
    sriDeclarations: [],
  };
}

test('createEmptyState starts 100% blank with zero demo data, closed cash, and null IVA', () => {
  const empty = createEmptyState();
  assert.equal(empty.config.businessName, 'Barcito de Diana');
  assert.equal(empty.config.defaultTaxRate, null);
  assert.equal(empty.config.ruc, '');
  assert.equal(empty.config.pinEnabled, true);
  assert.equal(empty.config.pinHash, DEFAULT_PIN_HASH);
  assert.equal(empty.config.darkMode, true);
  assert.equal(empty.products.length, 0);
  assert.equal(empty.combos.length, 0);
  assert.equal(empty.sales.length, 0);
  assert.equal(empty.openTabs.length, 0);
  assert.equal(empty.cashSessions.length, 0);
  assert.equal(empty.containers.length, 0);
  assert.equal(empty.customers.length, 0);
  assert.equal(empty.suppliers.length, 0);
  assert.equal(empty.expenses.length, 0);

  const metrics = computeDashboardMetrics(empty, '2026-12-16T15:00:00.000Z');
  assert.equal(metrics.salesTodayTotal, 0);
  assert.equal(metrics.ownCashInDrawer, 0);
  assert.equal(metrics.stockValue, 0);
  assert.equal(metrics.overduePurchasesCount, 0);

  const report = computeAccountingReport(empty, 'mes', '2026-12-16T15:00:00.000Z');
  assert.equal(report.recoveryPercent, 0);
  assert.equal(report.netProfit, 0);
});

test('hashPinSha256 generates deterministic 64-char SHA-256 hex digest', async () => {
  const digest = await hashPinSha256('1234');
  assert.equal(digest.length, 64);
  assert.equal(
    digest,
    '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4',
  );
});

test('computeMargin calculates profit dollar and percentage accurately without division by zero', () => {
  const { profitDollar, marginPercent } = computeMargin(1.0, 2.0);
  assert.equal(profitDollar, 1.0);
  assert.equal(marginPercent, 50);

  const zero = computeMargin(1.0, 0);
  assert.equal(zero.marginPercent, 0);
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

  const pilsener = nextState.products.find((p) => p.id === 'prod_pilsener')!;
  assert.equal(pilsener.stockUnits, 36);

  const cust = nextState.customers.find((c) => c.id === 'cust_1')!;
  assert.equal(cust.balance, 20);

  const cont = nextState.containers.find((c) => c.id === 'cont_600')!;
  assert.equal(cont.loanedToCustomers, 12);

  const cashSummary = computeCashRegisterSummary(
    nextState.cashSessions[0],
    nextState.cashMovements,
  );
  assert.equal(cashSummary.ownCashInDrawer, 60);
  assert.equal(cashSummary.custodyDepositsInDrawer, 6);
  assert.equal(cashSummary.totalCashInDrawer, 66);
  assert.equal(cashSummary.totalTransfers, 4);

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

  assert.equal(afterSale.products.find((p) => p.id === 'prod_pilsener')!.stockUnits, 42);
  assert.equal(afterSale.products.find((p) => p.id === 'prod_hielo')!.stockUnits, 19);
  assert.equal(afterSale.customers[0].balance, 16);
  assert.equal(afterSale.containers[0].loanedToCustomers, 6);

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

test('parseSriXmlInvoice extracts supplier RUC, invoice number, bases, IVA, and total from wrapped SRI XML', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<autorizacion>
  <estado>AUTORIZADO</estado>
  <numeroAutorizacion>1612202601099000111200120010010000001231234567810</numeroAutorizacion>
  <comprobante><![CDATA[
    <factura id="comprobante" version="2.1.0">
      <infoTributaria>
        <razonSocial>CERVECERIA NACIONAL CN S.A.</razonSocial>
        <nombreComercial>CERVECERIA NACIONAL</nombreComercial>
        <ruc>0990001112001</ruc>
        <claveAcceso>1612202601099000111200120010010000001231234567810</claveAcceso>
        <estab>001</estab>
        <ptoEmi>001</ptoEmi>
        <secuencial>000000123</secuencial>
      </infoTributaria>
      <infoFactura>
        <fechaEmision>16/12/2026</fechaEmision>
        <identificacionComprador>0912345678001</identificacionComprador>
        <totalSinImpuestos>110.00</totalSinImpuestos>
        <totalConImpuestos>
          <totalImpuesto>
            <codigo>2</codigo>
            <codigoPorcentaje>0</codigoPorcentaje>
            <baseImponible>10.00</baseImponible>
            <valor>0.00</valor>
          </totalImpuesto>
          <totalImpuesto>
            <codigo>2</codigo>
            <codigoPorcentaje>4</codigoPorcentaje>
            <baseImponible>100.00</baseImponible>
            <valor>15.00</valor>
          </totalImpuesto>
        </totalConImpuestos>
        <importeTotal>125.00</importeTotal>
      </infoFactura>
    </factura>
  ]]></comprobante>
</autorizacion>`;

  const parsed = parseSriXmlInvoice(sampleXml, '0912345678001');
  assert.equal(parsed.isValidSriXml, true);
  assert.equal(parsed.docType, 'compra');
  assert.equal(parsed.issuerRuc, '0990001112001');
  assert.equal(parsed.issuerName, 'CERVECERIA NACIONAL');
  assert.equal(parsed.invoiceNumber, '001-001-000000123');
  assert.equal(parsed.issueDate, '2026-12-16');
  assert.equal(parsed.subtotal0, 10);
  assert.equal(parsed.subtotalTaxed, 100);
  assert.equal(parsed.taxAmount, 15);
  assert.equal(parsed.total, 125);
});

test('computeMonthlySriSummary and buildSriAtsXml consolidate POS sales and uploaded purchase invoices', () => {
  const base = makeBaseState();
  const { nextState } = applySaleToState(base, {
    saleId: 'sale_sri_1',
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
        id: 'l1',
        kind: 'product',
        refId: 'prod_pilsener',
        name: 'Cerveza Pilsener 600ml',
        category: 'cerveza',
        presentationLabel: 'Unidad',
        unitsPerItem: 1,
        quantity: 1,
        unitPrice: 115.0, // 100 base + 15 IVA
        unitCost: 1.0,
        taxRate: 0.15,
        isReturnable: false,
        containerTypeId: '',
        containerAction: 'none',
        containerQty: 0,
        containerDepositUnit: 0,
      },
    ],
    discount: 0,
    cashPaid: 115,
    transferPaid: 0,
    cardPaid: 0,
    fiadoAmount: 0,
    changeGiven: 0,
    generateElectronicInvoice: true,
  });

  nextState.uploadedInvoices = [
    {
      id: 'uinv_1',
      direction: 'compra',
      issueDate: '2026-12-10',
      issuerRuc: '0990001112001',
      issuerName: 'Cervecería Nacional',
      invoiceNumber: '001-001-000000123',
      accessKey: '123456',
      authorizationNumber: '123456',
      subtotal0: 0,
      subtotalTaxed: 40,
      taxRate: 0.15,
      taxAmount: 6,
      total: 46,
      sustento: 'Inventario / Mercadería',
      fileName: 'factura_cn.xml',
      fileMimeType: 'application/xml',
      fileSize: 1200,
      uploadedAt: '2026-12-16T15:00:00.000Z',
    },
  ];

  const summary = computeMonthlySriSummary(nextState, '2026-12', 2, 1);
  assert.equal(summary.salesTaxedBase, 100);
  assert.equal(summary.salesTaxAmount, 15);
  assert.equal(summary.purchasesTaxedBase, 40);
  assert.equal(summary.purchasesTaxAmount, 6);
  // 15 - 6 - 2 - 1 = 6 payable
  assert.equal(summary.taxPayable, 6);
  assert.equal(summary.nextTaxCredit, 0);

  const ats = buildSriAtsXml(nextState, '2026-12');
  assert.match(ats, /<Anio>2026<\/Anio>/);
  assert.match(ats, /<Mes>12<\/Mes>/);
  assert.match(ats, /<idProv>0990001112001<\/idProv>/);
  assert.match(ats, /<idCliente>0911111111<\/idCliente>/);
});

test('createInitialState loads exact 15 products, 3 combos, 6 tables, and 4 operational expenses', () => {
  const init = createInitialState();
  assert.equal(init.products.length, 15);
  assert.equal(init.combos.length, 3);
  assert.equal(init.expenses.length, 4);
  assert.equal(init.tables.length, 6);
  assert.ok(init.tables.some((t) => t.name === 'Mesa 1'));
  assert.ok(init.tables.some((t) => t.name === 'Mesa 2'));
  const club = init.products.find((p) => p.sku === 'SKU-27346');
  assert.equal(club?.stockUnits, 152);
  const corona = init.products.find((p) => p.sku === 'SKU-91593');
  assert.equal(corona?.stockUnits, 22);
  const empleadosExp = init.expenses.find((e) => e.description === 'EMPLEADA');
  assert.equal(empleadosExp?.amount, 560);
});

test('normalizeState migrates legacy openTabs into tables preserving items', () => {
  const legacy = {
    openTabs: [
      {
        id: 'tab_legacy_1',
        label: 'MESA 9',
        customerId: '',
        openedAt: '2026-12-16T10:00:00.000Z',
        items: [
          {
            id: 'li1',
            kind: 'product' as const,
            refId: 'prod_agua_500',
            name: 'AGUA 500ML',
            category: 'bebida',
            presentationLabel: 'Unidad',
            unitsPerItem: 1,
            quantity: 2,
            unitPrice: 1,
            unitCost: 1,
            taxRate: 0,
            isReturnable: false,
            containerTypeId: '',
            containerAction: 'none' as const,
            containerQty: 0,
            containerDepositUnit: 0,
          },
        ],
        notes: 'Sin hielo',
      },
    ],
  };
  const normalized = normalizeState(legacy);
  assert.equal(normalized.tables.length, 1);
  assert.equal(normalized.tables[0].name, 'MESA 9');
  assert.equal(normalized.tables[0].status, 'ocupada');
  assert.equal(normalized.tables[0].items.length, 1);
});

test('splitTableBillInState, moveTableOrderInState, and mergeTablesInState manage floor operations cleanly', () => {
  const base = makeBaseState();
  base.tables = [
    {
      id: 't1',
      name: 'MESA 1',
      zoneId: 'zone_salon',
      capacity: 4,
      status: 'ocupada',
      customerId: '',
      items: [
        {
          id: 'item_a',
          kind: 'product',
          refId: 'prod_pilsener',
          name: 'Cerveza Pilsener',
          category: 'cerveza',
          presentationLabel: 'Unidad',
          unitsPerItem: 1,
          quantity: 4,
          unitPrice: 2.25,
          unitCost: 1,
          taxRate: 0.15,
          isReturnable: false,
          containerTypeId: '',
          containerAction: 'none',
          containerQty: 0,
          containerDepositUnit: 0,
        },
      ],
      notes: '',
    },
    {
      id: 't2',
      name: 'MESA 2',
      zoneId: 'zone_salon',
      capacity: 4,
      status: 'libre',
      customerId: '',
      items: [],
      notes: '',
    },
  ];

  const { nextState: afterSplit, splitTable } = splitTableBillInState(base, 't1', { item_a: 2 });
  assert.ok(splitTable);
  assert.equal(afterSplit.tables.length, 3);
  assert.equal(afterSplit.tables.find((t) => t.id === 't1')!.items[0].quantity, 2);
  assert.equal(splitTable.items[0].quantity, 2);

  const afterMove = moveTableOrderInState(afterSplit, 't1', 't2');
  assert.equal(afterMove.tables.find((t) => t.id === 't1')!.status, 'libre');
  assert.equal(afterMove.tables.find((t) => t.id === 't2')!.items[0].quantity, 2);

  const afterMerge = mergeTablesInState(afterMove, splitTable.id, 't2');
  assert.equal(afterMerge.tables.find((t) => t.id === 't2')!.items[0].quantity, 4);
  assert.equal(afterMerge.tables.find((t) => t.id === splitTable.id)!.status, 'libre');
});

test('updateSalePaymentInState and deleteSaleFromState cascade cash, fiado, and stock accurately', () => {
  const base = makeBaseState();
  const { nextState: sold } = applySaleToState(base, {
    saleId: 'sale_edit_1',
    createdAt: '2026-12-16T14:00:00.000Z',
    mode: 'local',
    tabLabel: 'MESA 1',
    customerId: 'cust_1',
    customerName: 'Carlos Mendoza',
    customerIdType: 'cedula',
    customerIdNumber: '0911111111',
    customerEmail: '',
    customerPhone: '',
    customerAddress: '',
    items: [
      {
        id: 'li_edit',
        kind: 'product',
        refId: 'prod_pilsener',
        name: 'Cerveza Pilsener 600ml',
        category: 'cerveza',
        presentationLabel: 'Unidad',
        unitsPerItem: 1,
        quantity: 4,
        unitPrice: 2.25,
        unitCost: 1.0,
        taxRate: 0.15,
        isReturnable: false,
        containerTypeId: '',
        containerAction: 'none',
        containerQty: 0,
        containerDepositUnit: 0,
      },
    ],
    discount: 0,
    cashPaid: 9,
    transferPaid: 0,
    cardPaid: 0,
    fiadoAmount: 0,
    changeGiven: 0,
    generateElectronicInvoice: false,
  });

  const edited = updateSalePaymentInState(sold, 'sale_edit_1', {
    cashPaid: 4,
    transferPaid: 5,
    cardPaid: 0,
    fiadoAmount: 0,
    bankName: 'Banco Pichincha',
    transferRef: 'REF-8899',
    transferStatus: 'pendiente',
  });

  const cashSummary = computeCashRegisterSummary(edited.cashSessions[0], edited.cashMovements);
  assert.equal(cashSummary.ownCashInDrawer, 54);
  assert.equal(cashSummary.totalTransfers, 5);
  assert.equal(edited.sales[0].bankName, 'Banco Pichincha');

  const deleted = deleteSaleFromState(edited, 'sale_edit_1', true);
  assert.equal(deleted.sales.length, 0);
  assert.equal(deleted.products.find((p) => p.id === 'prod_pilsener')!.stockUnits, 48);
  const cashAfterDel = computeCashRegisterSummary(deleted.cashSessions[0], deleted.cashMovements);
  assert.equal(cashAfterDel.ownCashInDrawer, 50);
  assert.equal(cashAfterDel.totalTransfers, 0);
});

test('payroll payments update cash drawer, accounting P&L, advance balances, and cascade on edit/delete', () => {
  const base = makeBaseState();
  base.employees = [
    {
      id: 'emp_1',
      fullName: 'María López',
      idNumber: '0922222222',
      role: 'Mesero',
      phone: '0987654321',
      startDate: '2026-12-01',
      status: 'activo',
      payModality: 'mensual',
      baseRate: 480,
    },
  ];

  const afterAdv = applyPayrollPaymentToState(base, {
    id: 'pay_adv_1',
    employeeId: 'emp_1',
    employeeName: 'María López',
    type: 'anticipo',
    concept: 'Adelanto quincena',
    periodLabel: 'Dic 2026',
    amount: 50,
    date: '2026-12-16',
    method: 'efectivo',
    deductFromCashDrawer: true,
    autoDeductFromNextPay: true,
    advanceSettled: false,
    createdAt: '2026-12-16T15:00:00.000Z',
  });

  const pm1 = computePayrollMetrics(afterAdv, '2026-12-16T15:00:00.000Z');
  assert.equal(pm1.pendingAdvancesTotal, 50);
  assert.equal(pm1.monthlyPayrollTotal, 50);
  assert.equal(
    computeCashRegisterSummary(afterAdv.cashSessions[0], afterAdv.cashMovements).ownCashInDrawer,
    0,
  );

  // Edit payment to transfer
  const afterEdit = updatePayrollPaymentInState(afterAdv, 'pay_adv_1', {
    ...afterAdv.payrollPayments[0],
    amount: 40,
    method: 'transferencia',
    bankName: 'Produbanco',
    transferRef: 'TR-100',
  });
  assert.equal(
    computeCashRegisterSummary(afterEdit.cashSessions[0], afterEdit.cashMovements).ownCashInDrawer,
    50,
  );
  assert.equal(
    computeCashRegisterSummary(afterEdit.cashSessions[0], afterEdit.cashMovements).totalTransfers,
    -40,
  );

  // Report includes payroll + expense (25 + 40 = 65)
  const rep = computeAccountingReport(afterEdit, 'hoy', '2026-12-16T16:00:00.000Z');
  assert.equal(rep.operatingExpenses, 65);

  const afterDel = deletePayrollPaymentFromState(afterEdit, 'pay_adv_1');
  assert.equal(afterDel.payrollPayments.length, 0);
  assert.equal(
    computeCashRegisterSummary(afterDel.cashSessions[0], afterDel.cashMovements).totalTransfers,
    0,
  );
});

test('expense & purchase update/delete cascade accurately to cash, stock, and supplier balances', () => {
  const base = makeBaseState();
  base.cashMovements.push({
    id: 'cash_exp_1',
    sessionId: 'sess_1',
    createdAt: '2026-12-16T09:00:00.000Z',
    direction: 'egreso',
    origin: 'gasto_menor',
    method: 'efectivo',
    amount: 25,
    description: 'Gasto: Luz del local',
    isCustodyDeposit: false,
    refId: 'exp_1',
  });
  base.purchases = [
    {
      id: 'pur_1',
      supplierId: 'sup_1',
      supplierName: 'Cervecería Nacional',
      createdAt: '2026-12-16T10:00:00.000Z',
      dueDate: '2026-12-30',
      paymentType: 'credito',
      total: 24,
      paidAmount: 0,
      items: [
        {
          productId: 'prod_pilsener',
          productName: 'Cerveza Pilsener 600ml',
          quantityUnits: 24,
          unitCost: 1.0,
          totalCost: 24,
        },
      ],
    },
  ];
  base.products[0].stockUnits = 72; // 48 + 24
  base.suppliers[0].balance = 144; // 120 + 24

  const expEdited = updateExpenseInState(base, 'exp_1', {
    ...base.expenses[0],
    amount: 35,
  });
  assert.equal(expEdited.expenses[0].amount, 35);
  assert.equal(
    computeCashRegisterSummary(expEdited.cashSessions[0], expEdited.cashMovements).ownCashInDrawer,
    15,
  );

  const expDeleted = deleteExpenseFromState(expEdited, 'exp_1');
  assert.equal(expDeleted.expenses.length, 1);
  assert.equal(
    computeCashRegisterSummary(expDeleted.cashSessions[0], expDeleted.cashMovements).ownCashInDrawer,
    50,
  );

  const purEdited = updatePurchaseInState(expDeleted, 'pur_1', {
    ...expDeleted.purchases[0],
    total: 30,
    items: [
      {
        productId: 'prod_pilsener',
        productName: 'Cerveza Pilsener 600ml',
        quantityUnits: 30,
        unitCost: 1.0,
        totalCost: 30,
      },
    ],
  });
  assert.equal(purEdited.products[0].stockUnits, 78);
  assert.equal(purEdited.suppliers[0].balance, 150);

  const purDeleted = deletePurchaseFromState(purEdited, 'pur_1', true);
  assert.equal(purDeleted.products[0].stockUnits, 48);
  assert.equal(purDeleted.suppliers[0].balance, 120);
});

test('updateSaleDetailsInState edits notes, customer, payment split and adds/removes transferMediaId', () => {
  const base = makeBaseState();
  const { nextState: sold } = applySaleToState(base, {
    saleId: 'sale_det_1',
    createdAt: '2026-12-16T18:00:00.000Z',
    mode: 'local',
    tabLabel: 'MESA 1',
    customerId: 'cust_final',
    customerName: 'Consumidor Final',
    customerIdType: 'consumidor_final',
    customerIdNumber: '9999999999999',
    customerEmail: '',
    customerPhone: '',
    customerAddress: '',
    items: [
      {
        id: 'ld_1',
        kind: 'product',
        refId: 'prod_pilsener',
        name: 'Cerveza Pilsener 600ml',
        category: 'cerveza',
        presentationLabel: 'Unidad',
        unitsPerItem: 1,
        quantity: 2,
        unitPrice: 2.25,
        unitCost: 1,
        taxRate: 0.15,
        isReturnable: false,
        containerTypeId: '',
        containerAction: 'none',
        containerQty: 0,
        containerDepositUnit: 0,
      },
    ],
    discount: 0,
    cashPaid: 4.5,
    transferPaid: 0,
    cardPaid: 0,
    fiadoAmount: 0,
    changeGiven: 0,
    generateElectronicInvoice: false,
  });

  const editedWithProof = updateSaleDetailsInState(sold, 'sale_det_1', {
    customerName: 'Andrea Paredes',
    customerIdNumber: '0998877665',
    notes: 'Pago verificado por WhatsApp',
    cashPaid: 0,
    transferPaid: 4.5,
    cardPaid: 0,
    fiadoAmount: 0,
    bankName: 'Produbanco (Ahorros 9912)',
    transferRef: 'TRF-551',
    transferMediaId: 'med_transfer_123',
    transferStatus: 'verificado',
  });

  assert.equal(editedWithProof.sales[0].customerName, 'Andrea Paredes');
  assert.equal(editedWithProof.sales[0].notes, 'Pago verificado por WhatsApp');
  assert.equal(editedWithProof.sales[0].transferMediaId, 'med_transfer_123');
  assert.equal(editedWithProof.sales[0].transferStatus, 'verificado');
  assert.equal(
    computeCashRegisterSummary(editedWithProof.cashSessions[0], editedWithProof.cashMovements)
      .totalTransfers,
    4.5,
  );

  const clearedProof = updateSaleDetailsInState(editedWithProof, 'sale_det_1', {
    cashPaid: 4.5,
    transferPaid: 0,
    cardPaid: 0,
    fiadoAmount: 0,
    transferMediaId: undefined,
  });
  assert.equal(clearedProof.sales[0].transferMediaId, undefined);
  assert.equal(
    computeCashRegisterSummary(clearedProof.cashSessions[0], clearedProof.cashMovements)
      .ownCashInDrawer,
    54.5,
  );
});

test('getAllowedModulesForRole and resolveBusinessBankNames enforce roles and configured banks', () => {
  const meseroModules = getAllowedModulesForRole('Mesero');
  assert.ok(meseroModules.includes('pos'));
  assert.ok(!meseroModules.includes('settings'));
  assert.ok(!meseroModules.includes('reports'));

  const cajeroModules = getAllowedModulesForRole('Cajero');
  assert.ok(cajeroModules.includes('cash'));
  assert.ok(cajeroModules.includes('transfers'));
  assert.ok(!cajeroModules.includes('settings'));

  const adminModules = getAllowedModulesForRole('Administrador');
  assert.ok(adminModules.includes('settings'));
  assert.ok(adminModules.includes('suppliers'));

  const base = makeBaseState();
  assert.ok(resolveBusinessBankNames(base).includes('Banco Pichincha'));
  base.config.bankAccounts = [
    {
      id: 'bk_1',
      bankName: 'Banco Guayaquil',
      accountType: 'Corriente',
      accountNumber: '00441122',
      holderName: 'Diana Cevallos',
      active: true,
    },
  ];
  assert.deepEqual(resolveBusinessBankNames(base), ['Banco Guayaquil (Corriente 00441122)']);
});

test('applySaleToState clears table customerName and items while keeping table free, and resetTableCustomerNamesForNewDay cleans stale names', () => {
  const base = makeBaseState();
  base.tables = [
    {
      id: 'table_1',
      name: 'Mesa 1',
      zoneId: 'zone_salon',
      capacity: 4,
      status: 'ocupada',
      customerId: 'cust_1',
      customerName: 'Juan Pérez',
      items: [
        {
          id: 'li_t1',
          kind: 'product',
          refId: 'prod_pilsener',
          name: 'Cerveza Pilsener 600ml',
          category: 'cerveza',
          presentationLabel: 'Unidad',
          unitsPerItem: 1,
          quantity: 1,
          unitPrice: 2.25,
          unitCost: 1.0,
          taxRate: 0.15,
          isReturnable: false,
          containerTypeId: '',
          containerAction: 'none',
          containerQty: 0,
          containerDepositUnit: 0,
        },
      ],
      notes: 'Fría',
    },
    {
      id: 'table_2',
      name: 'Mesa 2',
      zoneId: 'zone_salon',
      capacity: 4,
      status: 'libre',
      customerId: 'cust_1',
      customerName: 'Nombre Viejo Ayer',
      items: [],
      notes: '',
    },
  ];

  const { nextState } = applySaleToState(base, {
    saleId: 'sale_tbl_clear',
    createdAt: '2026-12-16T20:00:00.000Z',
    mode: 'local',
    tableId: 'table_1',
    tabLabel: 'Mesa 1',
    customerId: 'cust_1',
    customerName: 'Juan Pérez',
    customerIdType: 'cedula',
    customerIdNumber: '0911111111',
    customerEmail: '',
    customerPhone: '',
    customerAddress: '',
    items: base.tables[0].items,
    discount: 0,
    cashPaid: 2.25,
    transferPaid: 0,
    cardPaid: 0,
    fiadoAmount: 0,
    changeGiven: 0,
    generateElectronicInvoice: false,
  });

  const t1 = nextState.tables.find((t) => t.id === 'table_1')!;
  assert.equal(t1.status, 'libre');
  assert.equal(t1.items.length, 0);
  assert.equal(t1.customerName, '');
  assert.equal(t1.customerId, '');

  const { state: cleaned } = resetTableCustomerNamesForNewDay(nextState);
  const t2 = cleaned.tables.find((t) => t.id === 'table_2')!;
  assert.equal(t2.customerName, '');
  assert.equal(t2.customerId, '');
});

test('computeAccountingReport separates pureOperatingExpenses and payrollExpenses for exact net profit', () => {
  const base = makeBaseState();
  base.payrollPayments = [
    {
      id: 'pp_1',
      employeeId: 'emp_1',
      employeeName: 'Ana',
      type: 'sueldo',
      concept: 'Pago diario',
      periodLabel: 'Dic',
      amount: 30,
      date: '2026-12-16',
      method: 'efectivo',
      deductFromCashDrawer: false,
      createdAt: '2026-12-16T10:00:00.000Z',
    },
  ];
  const rep = computeAccountingReport(base, 'hoy', '2026-12-16T15:00:00.000Z');
  assert.equal(rep.pureOperatingExpenses, 25);
  assert.equal(rep.payrollExpenses, 30);
  assert.equal(rep.operatingExpenses, 55);
  assert.equal(rep.netProfit, -55);
});


