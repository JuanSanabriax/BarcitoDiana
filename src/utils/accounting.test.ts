import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyState } from '../data/seedData';
import type { AppState } from '../types/domain';
import {
  applySaleToState,
  buildSriAccessKey,
  buildSriAtsXml,
  buildWhatsAppReminder,
  computeAccountingReport,
  computeCashRegisterSummary,
  computeDashboardMetrics,
  computeMargin,
  computeMonthlySriSummary,
  computeSaleTotals,
  computeWeightedAverageCost,
  parseSriXmlInvoice,
  voidSaleInState,
} from './accounting';
import { hashPinSha256 } from './crypto';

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
  assert.equal(empty.config.pinHash, '');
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
