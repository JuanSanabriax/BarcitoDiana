import type {
  AppState,
  AuditLogEntry,
  CashMovement,
  CashSession,
  ContainerType,
  Customer,
  CustomerPayment,
  ExpenseOrInvestment,
  IdentificationType,
  ModuleId,
  PaymentMethod,
  PayrollPayment,
  Product,
  Purchase,
  RestaurantTable,
  Sale,
  SaleLineItem,
  SaleMode,
  StaffSystemRole,
  StoreConfig,
  TransferVerificationStatus,
} from '../types/domain';

export function round2(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round((safe + Number.EPSILON) * 100) / 100;
}

export function formatUSD(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}$${Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-EC', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-EC', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function isSameDay(isoA: string, isoB: string): boolean {
  return isoA.slice(0, 10) === isoB.slice(0, 10);
}

export function isSameMonth(isoA: string, isoB: string): boolean {
  return isoA.slice(0, 7) === isoB.slice(0, 7);
}

export function computeMargin(unitCost: number, sellingPrice: number): {
  profitDollar: number;
  marginPercent: number;
} {
  const profitDollar = round2(sellingPrice - unitCost);
  const marginPercent = sellingPrice > 0 ? round2((profitDollar / sellingPrice) * 100) : 0;
  return { profitDollar, marginPercent };
}

export function computeWeightedAverageCost(
  currentStock: number,
  currentUnitCost: number,
  addedQty: number,
  addedUnitCost: number,
): number {
  const safeCurrentStock = Math.max(0, currentStock);
  const totalQty = safeCurrentStock + addedQty;
  if (totalQty <= 0) return round2(addedUnitCost);
  const totalValue = safeCurrentStock * currentUnitCost + addedQty * addedUnitCost;
  return round2(totalValue / totalQty);
}

/**
 * Computes tax-broken-down totals from retail tax-inclusive line prices.
 */
export function computeSaleTotals(
  items: SaleLineItem[],
  discount = 0,
): {
  subtotal: number;
  taxTotal: number;
  total: number;
  totalCost: number;
  containerDepositTotal: number;
} {
  let grossTotal = 0;
  let totalCost = 0;
  let containerDepositTotal = 0;

  for (const item of items) {
    const lineGross = item.unitPrice * item.quantity;
    grossTotal += lineGross;
    totalCost += item.unitCost * item.unitsPerItem * item.quantity;
    if (item.isReturnable && item.containerAction === 'dejo_deposito') {
      containerDepositTotal += item.containerQty * item.containerDepositUnit;
    }
  }

  const safeDiscount = Math.min(Math.max(0, discount), grossTotal);
  const netRatio = grossTotal > 0 ? (grossTotal - safeDiscount) / grossTotal : 1;

  let subtotal = 0;
  let taxTotal = 0;

  for (const item of items) {
    const lineAfterDiscount = item.unitPrice * item.quantity * netRatio;
    const base = item.taxRate > 0 ? lineAfterDiscount / (1 + item.taxRate) : lineAfterDiscount;
    const tax = lineAfterDiscount - base;
    subtotal += base;
    taxTotal += tax;
  }

  const total = round2(grossTotal - safeDiscount);
  return {
    subtotal: round2(subtotal),
    taxTotal: round2(taxTotal),
    total,
    totalCost: round2(totalCost),
    containerDepositTotal: round2(containerDepositTotal),
  };
}

export function formatSriSequential(
  establishment: string,
  emissionPoint: string,
  sequentialNumber: number,
): string {
  const est = establishment.padStart(3, '0').slice(0, 3);
  const pto = emissionPoint.padStart(3, '0').slice(0, 3);
  const seq = String(Math.max(1, sequentialNumber)).padStart(9, '0');
  return `${est}-${pto}-${seq}`;
}

export function computeMod11CheckDigit(digits48: string): number {
  let factor = 2;
  let sum = 0;
  for (let i = digits48.length - 1; i >= 0; i--) {
    const digit = Number(digits48[i]) || 0;
    sum += digit * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const mod = 11 - (sum % 11);
  if (mod === 11) return 0;
  if (mod === 10) return 1;
  return mod;
}

export function buildSriAccessKey(params: {
  dateIso: string;
  docTypeCode?: string; // '01' factura
  ruc: string;
  environment: 'pruebas' | 'produccion';
  establishment: string;
  emissionPoint: string;
  sequentialNumber: number;
  numericCode?: string;
}): string {
  const d = new Date(params.dateIso);
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const dd = String(validDate.getDate()).padStart(2, '0');
  const mm = String(validDate.getMonth() + 1).padStart(2, '0');
  const yyyy = String(validDate.getFullYear());
  const fecha = `${dd}${mm}${yyyy}`; // 8
  const tipo = (params.docTypeCode || '01').padStart(2, '0').slice(0, 2); // 2
  const ruc = (params.ruc.replace(/\D/g, '') || '0999999999001').padStart(13, '0').slice(0, 13); // 13
  const amb = params.environment === 'produccion' ? '2' : '1'; // 1
  const est = params.establishment.replace(/\D/g, '').padStart(3, '0').slice(0, 3); // 3
  const pto = params.emissionPoint.replace(/\D/g, '').padStart(3, '0').slice(0, 3); // 3
  const sec = String(Math.max(1, params.sequentialNumber)).padStart(9, '0').slice(0, 9); // 9
  const cod = (params.numericCode || '12345678').replace(/\D/g, '').padStart(8, '0').slice(0, 8); // 8
  const tipoEmision = '1'; // 1
  const base48 = `${fecha}${tipo}${ruc}${amb}${est}${pto}${sec}${cod}${tipoEmision}`;
  const dv = computeMod11CheckDigit(base48);
  return `${base48}${dv}`;
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function mapSriIdTypeCode(idType: IdentificationType): string {
  switch (idType) {
    case 'ruc':
      return '04';
    case 'cedula':
      return '05';
    case 'pasaporte':
      return '06';
    default:
      return '07'; // Consumidor final
  }
}

export function buildSriXmlPreview(sale: Sale, config: StoreConfig): string {
  const modeNote =
    config.sriEnvironment === 'pruebas'
      ? '<!-- COMPROBANTE SIMULADO EN MODO PRUEBA - SIN VALIDEZ LEGAL ANTE EL SRI -->'
      : '<!-- ESTRUCTURA XML LISTA PARA FIRMA ELECTRONICA .P12 Y RECEPCION SRI -->';
  const [est, pto, sec] = sale.invoiceSequential.split('-');

  // Group tax bases & amounts dynamically by configured taxRate on each item
  const grossSum = sale.items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
  const netRatio = grossSum > 0 ? Math.max(0, (grossSum - sale.discount) / grossSum) : 1;
  const taxGroups = new Map<number, { base: number; valor: number }>();

  for (const item of sale.items) {
    const rate = Math.max(0, Number.isFinite(item.taxRate) ? item.taxRate : 0);
    const lineGross = item.unitPrice * item.quantity * netRatio;
    const base = rate > 0 ? lineGross / (1 + rate) : lineGross;
    const ivaVal = lineGross - base;
    const prev = taxGroups.get(rate) || { base: 0, valor: 0 };
    taxGroups.set(rate, {
      base: round2(prev.base + base),
      valor: round2(prev.valor + ivaVal),
    });
  }

  const taxCodeForRate = (rate: number) => {
    const pct = Math.round(rate * 100);
    if (pct === 0) return '0';
    if (pct === 12) return '2';
    if (pct === 14) return '3';
    if (pct === 15) return '4';
    return '4';
  };

  const totalImpuestosXml = Array.from(taxGroups.entries())
    .map(
      ([rate, grp]) => `      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>${taxCodeForRate(rate)}</codigoPorcentaje>
        <baseImponible>${grp.base.toFixed(2)}</baseImponible>
        <valor>${grp.valor.toFixed(2)}</valor>
      </totalImpuesto>`,
    )
    .join('\n');

  const detallesXml = sale.items
    .map((item) => {
      const rate = Math.max(0, Number.isFinite(item.taxRate) ? item.taxRate : 0);
      const lineGross = item.unitPrice * item.quantity;
      const base = round2(rate > 0 ? lineGross / (1 + rate) : lineGross);
      const ivaVal = round2(lineGross - base);
      const unitBase = round2(base / Math.max(1, item.quantity));
      const codigoPorcentaje = taxCodeForRate(rate);
      return `    <detalle>
      <codigoPrincipal>${escapeXml(item.refId)}</codigoPrincipal>
      <descripcion>${escapeXml(`${item.name} (${item.presentationLabel})`)}</descripcion>
      <cantidad>${item.quantity.toFixed(2)}</cantidad>
      <precioUnitario>${unitBase.toFixed(2)}</precioUnitario>
      <descuento>0.00</descuento>
      <precioTotalSinImpuesto>${base.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>
        <impuesto>
          <codigo>2</codigo>
          <codigoPorcentaje>${codigoPorcentaje}</codigoPorcentaje>
          <tarifa>${Math.round(rate * 100)}</tarifa>
          <baseImponible>${base.toFixed(2)}</baseImponible>
          <valor>${ivaVal.toFixed(2)}</valor>
        </impuesto>
      </impuestos>
    </detalle>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
${modeNote}
<factura id="comprobante" version="2.1.0">
  <infoTributaria>
    <ambiente>${config.sriEnvironment === 'produccion' ? '2' : '1'}</ambiente>
    <tipoEmision>1</tipoEmision>
    <razonSocial>${escapeXml(config.legalName || config.businessName)}</razonSocial>
    <nombreComercial>${escapeXml(config.businessName)}</nombreComercial>
    <ruc>${escapeXml(config.ruc || 'PENDIENTE')}</ruc>
    <claveAcceso>${escapeXml(sale.accessKey)}</claveAcceso>
    <codDoc>01</codDoc>
    <estab>${escapeXml(est || config.establishmentCode)}</estab>
    <ptoEmi>${escapeXml(pto || config.emissionPointCode)}</ptoEmi>
    <secuencial>${escapeXml(sec || '000000001')}</secuencial>
    <dirMatriz>${escapeXml(config.mainAddress || 'S/N')}</dirMatriz>
  </infoTributaria>
  <infoFactura>
    <fechaEmision>${formatDateShort(sale.createdAt)}</fechaEmision>
    <dirEstablecimiento>${escapeXml(config.branchAddress || config.mainAddress || 'S/N')}</dirEstablecimiento>
    <obligadoContabilidad>NO</obligadoContabilidad>
    <tipoIdentificacionComprador>${mapSriIdTypeCode(sale.customerIdType)}</tipoIdentificacionComprador>
    <razonSocialComprador>${escapeXml(sale.customerName)}</razonSocialComprador>
    <identificacionComprador>${escapeXml(sale.customerIdNumber || '9999999999999')}</identificacionComprador>
    <totalSinImpuestos>${sale.subtotal.toFixed(2)}</totalSinImpuestos>
    <totalDescuento>${sale.discount.toFixed(2)}</totalDescuento>
    <totalConImpuestos>
${totalImpuestosXml}
    </totalConImpuestos>
    <importeTotal>${sale.total.toFixed(2)}</importeTotal>
    <moneda>DOLAR</moneda>
  </infoFactura>
  <detalles>
${detallesXml}
  </detalles>
</factura>`;
}

export function computeCashRegisterSummary(
  session: CashSession | undefined,
  movements: CashMovement[],
): {
  openingAmount: number;
  ownCashInDrawer: number;
  custodyDepositsInDrawer: number;
  totalCashInDrawer: number;
  totalTransfers: number;
  totalCards: number;
  salesCash: number;
  fiadoCollectionsCash: number;
  depositsReceivedCash: number;
  depositsReturnedCash: number;
  outflowsOwnCash: number;
} {
  const relevant = session
    ? movements.filter((m) => m.sessionId === session.id)
    : movements;

  const openingAmount = session ? session.openingAmount : 0;
  let ownCashDelta = 0;
  let custodyDeposits = 0;
  let totalTransfers = 0;
  let totalCards = 0;
  let salesCash = 0;
  let fiadoCollectionsCash = 0;
  let depositsReceivedCash = 0;
  let depositsReturnedCash = 0;
  let outflowsOwnCash = 0;

  for (const m of relevant) {
    const signed = m.direction === 'ingreso' ? m.amount : -m.amount;

    if (m.method === 'transferencia') {
      totalTransfers += signed;
    } else if (m.method === 'tarjeta') {
      totalCards += signed;
    } else {
      // efectivo
      if (m.isCustodyDeposit || m.origin === 'deposito_envase' || m.origin === 'devolucion_envase') {
        custodyDeposits += signed;
        if (m.direction === 'ingreso') depositsReceivedCash += m.amount;
        else depositsReturnedCash += m.amount;
      } else {
        ownCashDelta += signed;
        if (m.direction === 'ingreso') {
          if (m.origin === 'venta_contado') salesCash += m.amount;
          if (m.origin === 'abono_fiado') fiadoCollectionsCash += m.amount;
        } else {
          outflowsOwnCash += m.amount;
        }
      }
    }
  }

  const ownCashInDrawer = round2(openingAmount + ownCashDelta);
  const custodyDepositsInDrawer = round2(Math.max(0, custodyDeposits));
  const totalCashInDrawer = round2(ownCashInDrawer + custodyDepositsInDrawer);

  return {
    openingAmount: round2(openingAmount),
    ownCashInDrawer,
    custodyDepositsInDrawer,
    totalCashInDrawer,
    totalTransfers: round2(totalTransfers),
    totalCards: round2(totalCards),
    salesCash: round2(salesCash),
    fiadoCollectionsCash: round2(fiadoCollectionsCash),
    depositsReceivedCash: round2(depositsReceivedCash),
    depositsReturnedCash: round2(depositsReturnedCash),
    outflowsOwnCash: round2(outflowsOwnCash),
  };
}

export function computeAccountingReport(
  state: AppState,
  range: 'hoy' | 'semana' | 'mes' | 'todo',
  nowIso: string = new Date().toISOString(),
): {
  totalSales: number;
  collectedSales: number;
  fiadoSales: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  pureOperatingExpenses: number;
  payrollExpenses: number;
  wasteLoss: number;
  netProfit: number;
  capitalInvested: number;
  recoveryPercent: number;
  realCashAvailable: number;
  custodyCashTotal: number;
  totalReceivables: number;
  totalPayables: number;
  topProducts: Array<{
    productId: string;
    name: string;
    category: string;
    unitsSold: number;
    revenue: number;
    profit: number;
    takeawayRevenue: number;
    localRevenue: number;
  }>;
} {
  const now = new Date(nowIso);
  const inRange = (iso: string): boolean => {
    if (range === 'todo') return true;
    if (range === 'hoy') return isSameDay(iso, nowIso);
    if (range === 'mes') return isSameMonth(iso, nowIso);
    const d = new Date(iso);
    const diffDays = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
    return diffDays >= -1 && diffDays <= 7;
  };

  const activeSales = state.sales.filter((s) => s.status === 'completada' && inRange(s.createdAt));

  let totalSales = 0;
  let collectedSales = 0;
  let fiadoSales = 0;
  let cogs = 0;

  const productAgg = new Map<
    string,
    {
      productId: string;
      name: string;
      category: string;
      unitsSold: number;
      revenue: number;
      profit: number;
      takeawayRevenue: number;
      localRevenue: number;
    }
  >();

  for (const sale of activeSales) {
    totalSales += sale.total;
    fiadoSales += sale.fiadoAmount;
    collectedSales += Math.max(0, sale.total - sale.fiadoAmount);
    cogs += sale.totalCost;

    for (const item of sale.items) {
      const key = item.refId;
      const itemRev = item.unitPrice * item.quantity;
      const itemCost = item.unitCost * item.unitsPerItem * item.quantity;
      const existing = productAgg.get(key) || {
        productId: key,
        name: item.name,
        category: item.category,
        unitsSold: 0,
        revenue: 0,
        profit: 0,
        takeawayRevenue: 0,
        localRevenue: 0,
      };
      existing.unitsSold += item.unitsPerItem * item.quantity;
      existing.revenue = round2(existing.revenue + itemRev);
      existing.profit = round2(existing.profit + (itemRev - itemCost));
      if (sale.mode === 'llevar') {
        existing.takeawayRevenue = round2(existing.takeawayRevenue + itemRev);
      } else {
        existing.localRevenue = round2(existing.localRevenue + itemRev);
      }
      productAgg.set(key, existing);
    }
  }

  const operatingExpenses = state.expenses
    .filter((e) => e.kind === 'gasto' && inRange(e.createdAt))
    .reduce((acc, e) => acc + e.amount, 0);

  const payrollExpenses = (state.payrollPayments || [])
    .filter((p) => p.type !== 'descuento' && inRange(p.createdAt || `${p.date}T12:00:00.000Z`))
    .reduce((acc, p) => acc + p.amount, 0);

  const totalOperatingExpenses = round2(operatingExpenses + payrollExpenses);

  const wasteLoss = state.stockMovements
    .filter((m) => m.type === 'merma' && inRange(m.createdAt))
    .reduce((acc, m) => acc + Math.abs(m.quantityDelta) * m.unitCost, 0);

  const grossProfit = round2(totalSales - cogs);
  const netProfit = round2(grossProfit - totalOperatingExpenses - wasteLoss);

  // Capital invested across all time
  const capitalInvested = round2(
    state.expenses
      .filter((e) => e.kind === 'inversion')
      .reduce((acc, e) => acc + e.amount, 0),
  );

  // Accumulated net profit (all time) for ROI comparison
  const allTimeSales = state.sales.filter((s) => s.status === 'completada');
  const allTimeGross =
    allTimeSales.reduce((acc, s) => acc + s.total, 0) -
    allTimeSales.reduce((acc, s) => acc + s.totalCost, 0);
  const allTimeExpenses =
    state.expenses.filter((e) => e.kind === 'gasto').reduce((acc, e) => acc + e.amount, 0) +
    (state.payrollPayments || [])
      .filter((p) => p.type !== 'descuento')
      .reduce((acc, p) => acc + p.amount, 0);
  const allTimeWaste = state.stockMovements
    .filter((m) => m.type === 'merma')
    .reduce((acc, m) => acc + Math.abs(m.quantityDelta) * m.unitCost, 0);
  const allTimeNetProfit = round2(allTimeGross - allTimeExpenses - allTimeWaste);
  const recoveryPercent =
    capitalInvested > 0 ? round2(Math.max(0, (allTimeNetProfit / capitalInvested) * 100)) : 0;

  // Cash flow real across active cash session + bank
  const activeSession =
    state.cashSessions.find((s) => s.status === 'abierta') || state.cashSessions[0];
  const cashSummary = computeCashRegisterSummary(activeSession, state.cashMovements);

  const totalReceivables = round2(state.customers.reduce((acc, c) => acc + c.balance, 0));
  const totalPayables = round2(state.suppliers.reduce((acc, s) => acc + s.balance, 0));

  const topProducts = Array.from(productAgg.values()).sort((a, b) => b.revenue - a.revenue);

  return {
    totalSales: round2(totalSales),
    collectedSales: round2(collectedSales),
    fiadoSales: round2(fiadoSales),
    cogs: round2(cogs),
    grossProfit,
    operatingExpenses: totalOperatingExpenses,
    pureOperatingExpenses: round2(operatingExpenses),
    payrollExpenses: round2(payrollExpenses),
    wasteLoss: round2(wasteLoss),
    netProfit,
    capitalInvested,
    recoveryPercent,
    realCashAvailable: round2(cashSummary.ownCashInDrawer + cashSummary.totalTransfers),
    custodyCashTotal: cashSummary.custodyDepositsInDrawer,
    totalReceivables,
    totalPayables,
    topProducts,
  };
}

export function computeDashboardMetrics(
  state: AppState,
  nowIso: string = new Date().toISOString(),
): {
  salesTodayTotal: number;
  salesTodayCollected: number;
  salesTodayCash: number;
  salesTodayTransfer: number;
  salesTodayFiado: number;
  netProfitToday: number;
  netProfitMonth: number;
  ownCashInDrawer: number;
  bankTransfersNet: number;
  custodyCashInDrawer: number;
  totalReceivables: number;
  totalPayables: number;
  stockValue: number;
  lowStockProducts: Product[];
  overdueCustomers: Customer[];
  overduePurchasesCount: number;
  pendingContainersCount: number;
} {
  const todayReport = computeAccountingReport(state, 'hoy', nowIso);
  const monthReport = computeAccountingReport(state, 'mes', nowIso);
  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const cashSummary = computeCashRegisterSummary(activeSession, state.cashMovements);

  const todaySalesList = state.sales.filter(
    (s) => s.status === 'completada' && isSameDay(s.createdAt, nowIso),
  );
  const salesTodayCash = round2(todaySalesList.reduce((acc, s) => acc + (s.cashPaid || 0), 0));
  const salesTodayTransfer = round2(
    todaySalesList.reduce((acc, s) => acc + (s.transferPaid || 0), 0),
  );

  const stockValue = round2(
    state.products.reduce((acc, p) => acc + Math.max(0, p.stockUnits) * p.unitCost, 0),
  );
  const lowStockProducts = state.products.filter(
    (p) => p.active && p.stockUnits <= p.minStockUnits,
  );
  const todayDate = nowIso.slice(0, 10);
  const overdueCustomers = state.customers.filter(
    (c) => c.balance > 0 && c.lastDueDate && c.lastDueDate < todayDate,
  );
  const overduePurchasesCount = state.purchases.filter(
    (p) =>
      p.paymentType === 'credito' &&
      p.paidAmount < p.total &&
      Boolean(p.dueDate) &&
      p.dueDate < todayDate,
  ).length;
  const pendingContainersCount = state.containers.reduce(
    (acc, c) => acc + c.loanedToCustomers + c.owedToSuppliers,
    0,
  );

  return {
    salesTodayTotal: todayReport.totalSales,
    salesTodayCollected: todayReport.collectedSales,
    salesTodayCash,
    salesTodayTransfer,
    salesTodayFiado: todayReport.fiadoSales,
    netProfitToday: todayReport.netProfit,
    netProfitMonth: monthReport.netProfit,
    ownCashInDrawer: cashSummary.ownCashInDrawer,
    bankTransfersNet: cashSummary.totalTransfers,
    custodyCashInDrawer: cashSummary.custodyDepositsInDrawer,
    totalReceivables: todayReport.totalReceivables,
    totalPayables: todayReport.totalPayables,
    stockValue,
    lowStockProducts,
    overdueCustomers,
    overduePurchasesCount,
    pendingContainersCount,
  };
}

export function buildChartSeries(
  state: AppState,
  granularity: 'dia' | 'semana' | 'mes',
  nowIso: string = new Date().toISOString(),
): Array<{ label: string; sales: number; expenses: number; profit: number }> {
  const now = new Date(nowIso);
  const buckets: Array<{ key: string; label: string; sales: number; expenses: number; profit: number }> = [];

  if (granularity === 'dia') {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('es-EC', { weekday: 'short', day: 'numeric' });
      buckets.push({ key, label, sales: 0, expenses: 0, profit: 0 });
    }
    for (const s of state.sales) {
      if (s.status !== 'completada') continue;
      const b = buckets.find((x) => x.key === s.createdAt.slice(0, 10));
      if (b) {
        b.sales = round2(b.sales + s.total);
        b.profit = round2(b.profit + (s.total - s.totalCost));
      }
    }
    for (const e of state.expenses) {
      if (e.kind !== 'gasto') continue;
      const b = buckets.find((x) => x.key === e.createdAt.slice(0, 10));
      if (b) {
        b.expenses = round2(b.expenses + e.amount);
        b.profit = round2(b.profit - e.amount);
      }
    }
    for (const p of state.payrollPayments || []) {
      if (p.type === 'descuento') continue;
      const b = buckets.find((x) => x.key === (p.date || p.createdAt.slice(0, 10)));
      if (b) {
        b.expenses = round2(b.expenses + p.amount);
        b.profit = round2(b.profit - p.amount);
      }
    }
  } else if (granularity === 'semana') {
    for (let i = 3; i >= 0; i--) {
      const start = new Date(now);
      start.setDate(start.getDate() - (i * 7 + 6));
      const end = new Date(now);
      end.setDate(end.getDate() - i * 7);
      const key = `${start.toISOString().slice(0, 10)}_${end.toISOString().slice(0, 10)}`;
      const label = `Sem ${4 - i}`;
      buckets.push({ key, label, sales: 0, expenses: 0, profit: 0 });
    }
    const findBucket = (iso: string) => {
      const day = iso.slice(0, 10);
      return buckets.find((b) => {
        const [start, end] = b.key.split('_');
        return day >= start && day <= end;
      });
    };
    for (const s of state.sales) {
      if (s.status !== 'completada') continue;
      const b = findBucket(s.createdAt);
      if (b) {
        b.sales = round2(b.sales + s.total);
        b.profit = round2(b.profit + (s.total - s.totalCost));
      }
    }
    for (const e of state.expenses) {
      if (e.kind !== 'gasto') continue;
      const b = findBucket(e.createdAt);
      if (b) {
        b.expenses = round2(b.expenses + e.amount);
        b.profit = round2(b.profit - e.amount);
      }
    }
    for (const p of state.payrollPayments || []) {
      if (p.type === 'descuento') continue;
      const b = findBucket(p.date || p.createdAt);
      if (b) {
        b.expenses = round2(b.expenses + p.amount);
        b.profit = round2(b.profit - p.amount);
      }
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('es-EC', { month: 'short' });
      buckets.push({ key, label, sales: 0, expenses: 0, profit: 0 });
    }
    for (const s of state.sales) {
      if (s.status !== 'completada') continue;
      const b = buckets.find((x) => x.key === s.createdAt.slice(0, 7));
      if (b) {
        b.sales = round2(b.sales + s.total);
        b.profit = round2(b.profit + (s.total - s.totalCost));
      }
    }
    for (const e of state.expenses) {
      if (e.kind !== 'gasto') continue;
      const b = buckets.find((x) => x.key === e.createdAt.slice(0, 7));
      if (b) {
        b.expenses = round2(b.expenses + e.amount);
        b.profit = round2(b.profit - e.amount);
      }
    }
    for (const p of state.payrollPayments || []) {
      if (p.type === 'descuento') continue;
      const b = buckets.find((x) => x.key === (p.date || p.createdAt).slice(0, 7));
      if (b) {
        b.expenses = round2(b.expenses + p.amount);
        b.profit = round2(b.profit - p.amount);
      }
    }
  }

  return buckets.map(({ label, sales, expenses, profit }) => ({
    label,
    sales,
    expenses,
    profit,
  }));
}

export interface CompleteSaleInput {
  saleId: string;
  createdAt: string;
  mode: SaleMode;
  tabId?: string;
  tableId?: string;
  serverName?: string;
  tabLabel: string;
  customerId: string;
  customerName: string;
  customerIdType: IdentificationType;
  customerIdNumber: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  items: SaleLineItem[];
  discount: number;
  cashPaid: number;
  transferPaid: number;
  cardPaid: number;
  fiadoAmount: number;
  changeGiven: number;
  bankName?: string;
  transferRef?: string;
  transferHolder?: string;
  transferMediaId?: string;
  transferStatus?: TransferVerificationStatus;
  transferNotes?: string;
  depositMethod?: PaymentMethod;
  generateElectronicInvoice: boolean;
}

export function applySaleToState(state: AppState, input: CompleteSaleInput): {
  nextState: AppState;
  sale: Sale;
} {
  const totals = computeSaleTotals(input.items, input.discount);
  const seqNumber = state.config.nextSequential;
  const sequential = formatSriSequential(
    state.config.establishmentCode,
    state.config.emissionPointCode,
    seqNumber,
  );
  const accessKey = buildSriAccessKey({
    dateIso: input.createdAt,
    ruc: state.config.ruc,
    environment: state.config.sriEnvironment,
    establishment: state.config.establishmentCode,
    emissionPoint: state.config.emissionPointCode,
    sequentialNumber: seqNumber,
  });

  const sale: Sale = {
    id: input.saleId,
    createdAt: input.createdAt,
    mode: input.mode,
    tabLabel: input.tabLabel,
    ...(input.tableId ? { tableId: input.tableId } : {}),
    ...(input.serverName ? { serverName: input.serverName } : {}),
    customerId: input.customerId,
    customerName: input.customerName,
    customerIdType: input.customerIdType,
    customerIdNumber: input.customerIdNumber,
    customerEmail: input.customerEmail,
    customerPhone: input.customerPhone,
    customerAddress: input.customerAddress,
    items: input.items,
    subtotal: totals.subtotal,
    discount: round2(input.discount),
    taxTotal: totals.taxTotal,
    total: totals.total,
    totalCost: totals.totalCost,
    cashPaid: round2(input.cashPaid),
    transferPaid: round2(input.transferPaid),
    cardPaid: round2(input.cardPaid),
    fiadoAmount: round2(input.fiadoAmount),
    containerDepositAmount: totals.containerDepositTotal,
    changeGiven: round2(input.changeGiven),
    ...(input.transferPaid > 0
      ? {
          bankName: input.bankName || '',
          transferRef: input.transferRef || '',
          transferHolder: input.transferHolder || '',
          transferMediaId: input.transferMediaId || '',
          transferStatus: input.transferStatus || 'pendiente',
          transferNotes: input.transferNotes || '',
        }
      : {}),
    status: 'completada',
    invoiceStatus: input.generateElectronicInvoice
      ? state.config.sriEnvironment === 'produccion'
        ? 'pendiente'
        : 'borrador'
      : 'borrador',
    invoiceSequential: sequential,
    accessKey,
  };

  // Clone mutable slices
  const nextProducts = state.products.map((p) => ({ ...p }));
  const nextContainers = state.containers.map((c) => ({ ...c }));
  const nextStockMovements = [...state.stockMovements];
  const nextContainerMovements = [...state.containerMovements];
  const nextCashMovements = [...state.cashMovements];

  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'session_default';

  const deductProduct = (productId: string, units: number, isCombo: boolean) => {
    const prod = nextProducts.find((p) => p.id === productId);
    if (!prod) return;
    prod.stockUnits = round2(prod.stockUnits - units);
    nextStockMovements.unshift({
      id: `stk_${input.saleId}_${productId}_${nextStockMovements.length}`,
      productId: prod.id,
      productName: prod.name,
      createdAt: input.createdAt,
      type: isCombo ? 'combo' : 'venta',
      quantityDelta: -units,
      unitCost: prod.unitCost,
      reason: `Venta ${sequential} (${input.mode === 'local' ? 'Local' : 'Para llevar'})`,
    });
  };

  for (const item of input.items) {
    const totalBaseUnits = item.unitsPerItem * item.quantity;
    if (item.kind === 'combo') {
      const combo = state.combos.find((c) => c.id === item.refId);
      if (combo) {
        for (const ci of combo.items) {
          deductProduct(ci.productId, ci.units * item.quantity, true);
        }
      }
    } else {
      deductProduct(item.refId, totalBaseUnits, false);
    }

    // Handle returnable containers
    if (item.isReturnable && item.containerTypeId && item.containerQty > 0) {
      const cont = nextContainers.find((c) => c.id === item.containerTypeId);
      if (cont) {
        if (item.containerAction === 'trajo_vacio') {
          cont.emptyInStock += item.containerQty;
        } else if (item.containerAction === 'dejo_deposito') {
          const depAmt = round2(item.containerQty * item.containerDepositUnit);
          cont.loanedToCustomers += item.containerQty;
          nextContainerMovements.unshift({
            id: `cmv_${input.saleId}_${cont.id}_${nextContainerMovements.length}`,
            containerTypeId: cont.id,
            customerId: input.customerId,
            customerName: input.customerName,
            createdAt: input.createdAt,
            kind: 'deposito',
            quantity: item.containerQty,
            depositAmount: depAmt,
            settled: false,
            saleId: input.saleId,
            notes: `Depósito garantía venta ${sequential}`,
          });
        } else if (item.containerAction === 'prestado') {
          cont.loanedToCustomers += item.containerQty;
          nextContainerMovements.unshift({
            id: `cmv_${input.saleId}_${cont.id}_${nextContainerMovements.length}`,
            containerTypeId: cont.id,
            customerId: input.customerId,
            customerName: input.customerName,
            createdAt: input.createdAt,
            kind: 'prestamo',
            quantity: item.containerQty,
            depositAmount: 0,
            settled: false,
            saleId: input.saleId,
            notes: `Envase prestado (fiado casco) venta ${sequential}`,
          });
        }
      }
    }
  }

  // Record cash / transfer / card movements (ONLY actual payments for products)
  if (input.cashPaid > 0) {
    nextCashMovements.unshift({
      id: `cash_${input.saleId}_ef`,
      sessionId,
      createdAt: input.createdAt,
      direction: 'ingreso',
      origin: 'venta_contado',
      method: 'efectivo',
      amount: round2(input.cashPaid),
      description: `Venta ${sequential} · ${input.customerName}`,
      isCustodyDeposit: false,
      refId: input.saleId,
    });
  }
  if (input.transferPaid > 0) {
    nextCashMovements.unshift({
      id: `cash_${input.saleId}_tr`,
      sessionId,
      createdAt: input.createdAt,
      direction: 'ingreso',
      origin: 'venta_contado',
      method: 'transferencia',
      amount: round2(input.transferPaid),
      description: `Venta ${sequential} · ${input.customerName}${input.transferRef ? ` (Ref: ${input.transferRef})` : ''}`,
      isCustodyDeposit: false,
      refId: input.saleId,
      bankName: input.bankName || '',
      transferRef: input.transferRef || '',
      transferMediaId: input.transferMediaId || '',
      transferStatus: input.transferStatus || 'pendiente',
    });
  }
  if (input.cardPaid > 0) {
    nextCashMovements.unshift({
      id: `cash_${input.saleId}_tj`,
      sessionId,
      createdAt: input.createdAt,
      direction: 'ingreso',
      origin: 'venta_contado',
      method: 'tarjeta',
      amount: round2(input.cardPaid),
      description: `Venta ${sequential} · ${input.customerName}`,
      isCustodyDeposit: false,
      refId: input.saleId,
    });
  }

  // Custody deposit cash movement (strictly separated from sales revenue!)
  if (totals.containerDepositTotal > 0) {
    nextCashMovements.unshift({
      id: `cash_${input.saleId}_dep`,
      sessionId,
      createdAt: input.createdAt,
      direction: 'ingreso',
      origin: 'deposito_envase',
      method: input.depositMethod || 'efectivo',
      amount: totals.containerDepositTotal,
      description: `Depósito garantía envase · ${input.customerName}`,
      isCustodyDeposit: true,
      refId: input.saleId,
    });
  }

  // Update customer fiado balance if applicable
  const nextCustomers = state.customers.map((c) => {
    if (c.id === input.customerId && input.fiadoAmount > 0) {
      const due = new Date(input.createdAt);
      due.setDate(due.getDate() + 15);
      return {
        ...c,
        balance: round2(c.balance + input.fiadoAmount),
        lastDueDate: c.lastDueDate || due.toISOString().slice(0, 10),
      };
    }
    return c;
  });

  const nextOpenTabs = input.tabId
    ? state.openTabs.filter((t) => t.id !== input.tabId)
    : state.openTabs;

  const nextTables = input.tableId
    ? (state.tables || []).map((t) =>
        t.id === input.tableId
          ? {
              ...t,
              status: 'libre' as const,
              items: [],
              customerId: '',
              customerName: '',
              serverName: undefined,
              openedAt: undefined,
              discount: 0,
              notes: '',
            }
          : t,
      )
    : state.tables || [];

  const nextState: AppState = appendAuditLog(
    {
      ...state,
      config: {
        ...state.config,
        nextSequential: seqNumber + 1,
        updatedAt: input.createdAt,
      },
      products: nextProducts,
      containers: nextContainers,
      sales: [sale, ...state.sales],
      openTabs: nextOpenTabs,
      tables: nextTables,
      cashMovements: nextCashMovements,
      containerMovements: nextContainerMovements,
      customers: nextCustomers,
      stockMovements: nextStockMovements,
    },
    {
      action: 'cobrar',
      entity: 'Venta',
      detail: `Venta ${sequential} (${formatUSD(totals.total)}) · ${input.tabLabel}`,
      timestamp: input.createdAt,
    },
  );

  return { nextState, sale };
}

export function voidSaleInState(
  state: AppState,
  saleId: string,
  reason: string,
  nowIso: string = new Date().toISOString(),
): AppState {
  const target = state.sales.find((s) => s.id === saleId);
  if (!target || target.status === 'anulada') return state;

  const nextProducts = state.products.map((p) => ({ ...p }));
  const nextContainers = state.containers.map((c) => ({ ...c }));
  const nextStockMovements = [...state.stockMovements];

  const restoreProduct = (productId: string, units: number) => {
    const prod = nextProducts.find((p) => p.id === productId);
    if (!prod) return;
    prod.stockUnits = round2(prod.stockUnits + units);
    nextStockMovements.unshift({
      id: `stk_void_${saleId}_${productId}_${nextStockMovements.length}`,
      productId: prod.id,
      productName: prod.name,
      createdAt: nowIso,
      type: 'anulacion',
      quantityDelta: units,
      unitCost: prod.unitCost,
      reason: `Anulación ${target.invoiceSequential}: ${reason}`,
    });
  };

  for (const item of target.items) {
    if (item.kind === 'combo') {
      const combo = state.combos.find((c) => c.id === item.refId);
      if (combo) {
        for (const ci of combo.items) {
          restoreProduct(ci.productId, ci.units * item.quantity);
        }
      }
    } else {
      restoreProduct(item.refId, item.unitsPerItem * item.quantity);
    }

    if (item.isReturnable && item.containerTypeId && item.containerQty > 0) {
      const cont = nextContainers.find((c) => c.id === item.containerTypeId);
      if (cont) {
        if (item.containerAction === 'trajo_vacio') {
          cont.emptyInStock = Math.max(0, cont.emptyInStock - item.containerQty);
        } else if (item.containerAction === 'dejo_deposito' || item.containerAction === 'prestado') {
          cont.loanedToCustomers = Math.max(0, cont.loanedToCustomers - item.containerQty);
        }
      }
    }
  }

  const nextContainerMovements = state.containerMovements.map((cm) =>
    cm.saleId === saleId ? { ...cm, settled: true, notes: `${cm.notes || ''} (Anulada)` } : cm,
  );

  // Reverse cash movements by inserting offsetting egreso entries in active session
  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const sessionId = activeSession ? activeSession.id : state.cashSessions[0]?.id || 'session_default';
  const nextCashMovements = [...state.cashMovements];

  if (target.cashPaid > 0) {
    nextCashMovements.unshift({
      id: `cash_void_${saleId}_ef`,
      sessionId,
      createdAt: nowIso,
      direction: 'egreso',
      origin: 'anulacion',
      method: 'efectivo',
      amount: target.cashPaid,
      description: `Reverso anulación ${target.invoiceSequential}`,
      isCustodyDeposit: false,
      refId: saleId,
    });
  }
  if (target.transferPaid > 0) {
    nextCashMovements.unshift({
      id: `cash_void_${saleId}_tr`,
      sessionId,
      createdAt: nowIso,
      direction: 'egreso',
      origin: 'anulacion',
      method: 'transferencia',
      amount: target.transferPaid,
      description: `Reverso anulación ${target.invoiceSequential}`,
      isCustodyDeposit: false,
      refId: saleId,
    });
  }
  if (target.cardPaid > 0) {
    nextCashMovements.unshift({
      id: `cash_void_${saleId}_tj`,
      sessionId,
      createdAt: nowIso,
      direction: 'egreso',
      origin: 'anulacion',
      method: 'tarjeta',
      amount: target.cardPaid,
      description: `Reverso anulación ${target.invoiceSequential}`,
      isCustodyDeposit: false,
      refId: saleId,
    });
  }
  if (target.containerDepositAmount > 0) {
    nextCashMovements.unshift({
      id: `cash_void_${saleId}_dep`,
      sessionId,
      createdAt: nowIso,
      direction: 'egreso',
      origin: 'devolucion_envase',
      method: 'efectivo',
      amount: target.containerDepositAmount,
      description: `Reverso depósito garantía ${target.invoiceSequential}`,
      isCustodyDeposit: true,
      refId: saleId,
    });
  }

  const nextCustomers = state.customers.map((c) => {
    if (c.id === target.customerId && target.fiadoAmount > 0) {
      return {
        ...c,
        balance: round2(Math.max(0, c.balance - target.fiadoAmount)),
      };
    }
    return c;
  });

  const nextSales = state.sales.map((s) =>
    s.id === saleId
      ? {
          ...s,
          status: 'anulada' as const,
          invoiceStatus: 'anulada' as const,
          voidedAt: nowIso,
          voidReason: reason,
        }
      : s,
  );

  return {
    ...state,
    products: nextProducts,
    containers: nextContainers,
    sales: nextSales,
    cashMovements: nextCashMovements,
    containerMovements: nextContainerMovements,
    customers: nextCustomers,
    stockMovements: nextStockMovements,
  };
}

export function buildWhatsAppReminder(
  customer: Customer,
  pendingContainersCount: number,
  businessName = 'Barcito de Diana',
): string {
  const parts: string[] = [
    `Hola ${customer.name}, te saludamos de ${businessName}.`,
  ];
  if (customer.balance > 0) {
    parts.push(`Tienes un saldo pendiente de ${formatUSD(customer.balance)} por consumos fiados.`);
  }
  if (pendingContainersCount > 0) {
    parts.push(
      `Además registramos ${pendingContainersCount} envase(s)/jaba(s) retornables pendientes de devolución.`,
    );
  }
  parts.push(`Cuando gustes puedes acercarte al local o escribirnos para coordinar tu abono. ¡Muchas gracias!`);
  return parts.join(' ');
}

export function buildCsvContent(headers: string[], rows: Array<Array<string | number>>): string {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))];
  return '\uFEFF' + lines.join('\r\n');
}

export interface ParsedSriXmlResult {
  isValidSriXml: boolean;
  docType: 'compra' | 'venta' | 'nota_credito';
  issuerRuc: string;
  issuerName: string;
  buyerRuc: string;
  invoiceNumber: string;
  accessKey: string;
  authorizationNumber: string;
  issueDate: string; // YYYY-MM-DD
  subtotal0: number;
  subtotalTaxed: number;
  taxRate: number;
  taxAmount: number;
  total: number;
}

function unescapeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractXmlTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? match[1].trim() : '';
}

export function parseSriXmlInvoice(
  rawXml: string,
  ownRuc = '',
): ParsedSriXmlResult {
  const authNumber = extractXmlTag(rawXml, 'numeroAutorizacion');
  let innerXml = rawXml;

  const compMatch = rawXml.match(/<comprobante\b[^>]*>([\s\S]*?)<\/comprobante>/i);
  if (compMatch) {
    let comp = compMatch[1].trim();
    const cdataMatch = comp.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i);
    if (cdataMatch) {
      comp = cdataMatch[1].trim();
    } else if (comp.includes('&lt;')) {
      comp = unescapeXmlEntities(comp);
    }
    if (comp.includes('<factura') || comp.includes('<notaCredito')) {
      innerXml = comp;
    }
  }

  const isNotaCredito = /<notaCredito\b/i.test(innerXml);
  const isFactura = /<factura\b/i.test(innerXml);
  const isValidSriXml = isFactura || isNotaCredito;

  const infoTributaria = extractXmlTag(innerXml, 'infoTributaria') || innerXml;
  const infoDoc =
    extractXmlTag(innerXml, 'infoFactura') ||
    extractXmlTag(innerXml, 'infoNotaCredito') ||
    innerXml;

  const issuerRuc = extractXmlTag(infoTributaria, 'ruc');
  const issuerName =
    extractXmlTag(infoTributaria, 'nombreComercial') ||
    extractXmlTag(infoTributaria, 'razonSocial');
  const buyerRuc = extractXmlTag(infoDoc, 'identificacionComprador');
  const estab = extractXmlTag(infoTributaria, 'estab');
  const ptoEmi = extractXmlTag(infoTributaria, 'ptoEmi');
  const secuencial = extractXmlTag(infoTributaria, 'secuencial');
  const invoiceNumber =
    estab && ptoEmi && secuencial
      ? `${estab.padStart(3, '0')}-${ptoEmi.padStart(3, '0')}-${secuencial.padStart(9, '0')}`
      : secuencial || '';
  const accessKey = extractXmlTag(infoTributaria, 'claveAcceso') || authNumber;

  const rawDate = extractXmlTag(infoDoc, 'fechaEmision'); // DD/MM/YYYY
  let issueDate = new Date().toISOString().slice(0, 10);
  const dateParts = rawDate.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dateParts) {
    issueDate = `${dateParts[3]}-${dateParts[2]}-${dateParts[1]}`;
  }

  // Parse <totalImpuesto> blocks for IVA (codigo = 2)
  const taxBlockSource = extractXmlTag(infoDoc, 'totalConImpuestos') || infoDoc;
  const taxBlocks = taxBlockSource.match(/<totalImpuesto\b[^>]*>[\s\S]*?<\/totalImpuesto>/gi) || [];

  let subtotal0 = 0;
  let subtotalTaxed = 0;
  let taxAmount = 0;
  let detectedRate = 0;

  for (const blk of taxBlocks) {
    const codigo = extractXmlTag(blk, 'codigo');
    if (codigo && codigo !== '2') continue; // 2 = IVA in Ecuador SRI
    const codPct = extractXmlTag(blk, 'codigoPorcentaje');
    const base = Number(extractXmlTag(blk, 'baseImponible')) || 0;
    const valor = Number(extractXmlTag(blk, 'valor')) || 0;

    if (codPct === '0' || (valor === 0 && codPct === '6')) {
      subtotal0 = round2(subtotal0 + base);
    } else {
      subtotalTaxed = round2(subtotalTaxed + base);
      taxAmount = round2(taxAmount + valor);
      if (base > 0 && valor > 0) {
        detectedRate = round2(valor / base);
      } else if (codPct === '4') {
        detectedRate = 0.15;
      } else if (codPct === '2') {
        detectedRate = 0.12;
      } else if (codPct === '3') {
        detectedRate = 0.14;
      }
    }
  }

  const totalSinImpuestos = Number(extractXmlTag(infoDoc, 'totalSinImpuestos')) || 0;
  if (subtotal0 === 0 && subtotalTaxed === 0 && totalSinImpuestos > 0) {
    subtotal0 = round2(totalSinImpuestos);
  }

  const totalFromXml =
    Number(extractXmlTag(infoDoc, 'importeTotal')) ||
    Number(extractXmlTag(infoDoc, 'valorModificacion')) ||
    0;
  const total = totalFromXml > 0 ? round2(totalFromXml) : round2(subtotal0 + subtotalTaxed + taxAmount);

  const cleanOwnRuc = ownRuc.replace(/\D/g, '');
  const cleanIssuerRuc = issuerRuc.replace(/\D/g, '');
  let docType: 'compra' | 'venta' | 'nota_credito' = 'compra';
  if (isNotaCredito) {
    docType = 'nota_credito';
  } else if (cleanOwnRuc && cleanIssuerRuc && cleanOwnRuc === cleanIssuerRuc) {
    docType = 'venta';
  }

  return {
    isValidSriXml,
    docType,
    issuerRuc,
    issuerName: unescapeXmlEntities(issuerName),
    buyerRuc,
    invoiceNumber,
    accessKey,
    authorizationNumber: authNumber || accessKey,
    issueDate,
    subtotal0,
    subtotalTaxed,
    taxRate: detectedRate,
    taxAmount,
    total,
  };
}

export interface MonthlySriSummary {
  period: string;
  posSalesCount: number;
  uploadedSalesCount: number;
  uploadedPurchasesCount: number;
  creditNotesCount: number;
  purchasesWithoutInvoiceCount: number;
  salesTaxedBase: number;
  salesZeroBase: number;
  salesTaxAmount: number;
  salesTotal: number;
  purchasesTaxedBase: number;
  purchasesZeroBase: number;
  purchasesTaxAmount: number;
  purchasesTotal: number;
  prevTaxCredit: number;
  withholdingTax: number;
  taxPayable: number;
  nextTaxCredit: number;
}

export function computeMonthlySriSummary(
  state: AppState,
  period: string,
  prevTaxCredit = 0,
  withholdingTax = 0,
): MonthlySriSummary {
  let salesTaxedBase = 0;
  let salesZeroBase = 0;
  let salesTaxAmount = 0;
  let posSalesCount = 0;
  let uploadedSalesCount = 0;
  let uploadedPurchasesCount = 0;
  let creditNotesCount = 0;

  // 1. POS completed sales in period
  for (const sale of state.sales) {
    if (sale.status !== 'completada' || sale.createdAt.slice(0, 7) !== period) continue;
    posSalesCount += 1;
    const grossSum = sale.items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
    const netRatio = grossSum > 0 ? Math.max(0, (grossSum - sale.discount) / grossSum) : 1;

    for (const item of sale.items) {
      const rate = Math.max(0, Number.isFinite(item.taxRate) ? item.taxRate : 0);
      const lineGross = item.unitPrice * item.quantity * netRatio;
      const base = rate > 0 ? lineGross / (1 + rate) : lineGross;
      const tax = lineGross - base;
      if (rate > 0) {
        salesTaxedBase += base;
        salesTaxAmount += tax;
      } else {
        salesZeroBase += base;
      }
    }
  }

  let purchasesTaxedBase = 0;
  let purchasesZeroBase = 0;
  let purchasesTaxAmount = 0;

  // 2. Uploaded invoices in period
  for (const inv of state.uploadedInvoices) {
    if (inv.issueDate.slice(0, 7) !== period) continue;
    if (inv.direction === 'venta') {
      uploadedSalesCount += 1;
      salesTaxedBase += inv.subtotalTaxed;
      salesZeroBase += inv.subtotal0;
      salesTaxAmount += inv.taxAmount;
    } else if (inv.direction === 'nota_credito') {
      creditNotesCount += 1;
      // Purchase credit note reduces IVA purchase credit; if own RUC, handled via negative adjustment
      purchasesTaxedBase = Math.max(0, purchasesTaxedBase - inv.subtotalTaxed);
      purchasesZeroBase = Math.max(0, purchasesZeroBase - inv.subtotal0);
      purchasesTaxAmount = Math.max(0, purchasesTaxAmount - inv.taxAmount);
    } else {
      uploadedPurchasesCount += 1;
      purchasesTaxedBase += inv.subtotalTaxed;
      purchasesZeroBase += inv.subtotal0;
      purchasesTaxAmount += inv.taxAmount;
    }
  }

  const posPurchasesCount = state.purchases.filter((p) => p.createdAt.slice(0, 7) === period).length;
  const purchasesWithoutInvoiceCount = Math.max(0, posPurchasesCount - uploadedPurchasesCount);

  const safePrevCredit = Math.max(0, Number.isFinite(prevTaxCredit) ? prevTaxCredit : 0);
  const safeWithholding = Math.max(0, Number.isFinite(withholdingTax) ? withholdingTax : 0);

  const roundedSalesTax = round2(salesTaxAmount);
  const roundedPurchTax = round2(purchasesTaxAmount);
  const netBalance = round2(roundedSalesTax - roundedPurchTax - safePrevCredit - safeWithholding);

  return {
    period,
    posSalesCount,
    uploadedSalesCount,
    uploadedPurchasesCount,
    creditNotesCount,
    purchasesWithoutInvoiceCount,
    salesTaxedBase: round2(salesTaxedBase),
    salesZeroBase: round2(salesZeroBase),
    salesTaxAmount: roundedSalesTax,
    salesTotal: round2(salesTaxedBase + salesZeroBase + roundedSalesTax),
    purchasesTaxedBase: round2(purchasesTaxedBase),
    purchasesZeroBase: round2(purchasesZeroBase),
    purchasesTaxAmount: roundedPurchTax,
    purchasesTotal: round2(purchasesTaxedBase + purchasesZeroBase + roundedPurchTax),
    prevTaxCredit: round2(safePrevCredit),
    withholdingTax: round2(safeWithholding),
    taxPayable: netBalance > 0 ? netBalance : 0,
    nextTaxCredit: netBalance < 0 ? round2(Math.abs(netBalance)) : 0,
  };
}

export function buildSriAtsXml(state: AppState, period: string): string {
  const [anio, mes] = period.split('-');
  const summary = computeMonthlySriSummary(state, period);
  const purchaseInvoices = state.uploadedInvoices.filter(
    (i) => i.issueDate.slice(0, 7) === period && i.direction === 'compra',
  );
  const posSales = state.sales.filter(
    (s) => s.status === 'completada' && s.createdAt.slice(0, 7) === period,
  );
  const uploadedSales = state.uploadedInvoices.filter(
    (i) => i.issueDate.slice(0, 7) === period && i.direction === 'venta',
  );

  const comprasXml = purchaseInvoices
    .map((inv) => {
      const [est, pto, sec] = (inv.invoiceNumber || '001-001-000000001').split('-');
      const dParts = inv.issueDate.split('-');
      const fechaFmt = dParts.length === 3 ? `${dParts[2]}/${dParts[1]}/${dParts[0]}` : inv.issueDate;
      return `    <detalleCompras>
      <codSustento>01</codSustento>
      <tpIdProv>01</tpIdProv>
      <idProv>${escapeXml(inv.issuerRuc || '9999999999001')}</idProv>
      <tipoComprobante>01</tipoComprobante>
      <parteRel>NO</parteRel>
      <fechaRegistro>${fechaFmt}</fechaRegistro>
      <establecimiento>${escapeXml((est || '001').padStart(3, '0').slice(0, 3))}</establecimiento>
      <puntoEmision>${escapeXml((pto || '001').padStart(3, '0').slice(0, 3))}</puntoEmision>
      <secuencial>${escapeXml((sec || '000000001').padStart(9, '0').slice(0, 9))}</secuencial>
      <fechaEmision>${fechaFmt}</fechaEmision>
      <autorizacion>${escapeXml(inv.authorizationNumber || inv.accessKey || '0000000000')}</autorizacion>
      <baseNoGraIva>0.00</baseNoGraIva>
      <baseImponible>${inv.subtotal0.toFixed(2)}</baseImponible>
      <baseImpGrav>${inv.subtotalTaxed.toFixed(2)}</baseImpGrav>
      <baseImpExe>0.00</baseImpExe>
      <montoIce>0.00</montoIce>
      <montoIva>${inv.taxAmount.toFixed(2)}</montoIva>
    </detalleCompras>`;
    })
    .join('\n');

  // Aggregate sales by customer identification for ATS <ventas>
  const salesByClient = new Map<
    string,
    { tpIdCliente: string; idCliente: string; count: number; base0: number; baseGrav: number; iva: number }
  >();

  for (const s of posSales) {
    const idNum = s.customerIdNumber || '9999999999999';
    const tpId = mapSriIdTypeCode(s.customerIdType);
    const prev = salesByClient.get(idNum) || {
      tpIdCliente: tpId,
      idCliente: idNum,
      count: 0,
      base0: 0,
      baseGrav: 0,
      iva: 0,
    };
    const grossSum = s.items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
    const netRatio = grossSum > 0 ? Math.max(0, (grossSum - s.discount) / grossSum) : 1;
    let b0 = 0;
    let bg = 0;
    let iv = 0;
    for (const item of s.items) {
      const rate = Math.max(0, item.taxRate || 0);
      const lg = item.unitPrice * item.quantity * netRatio;
      const b = rate > 0 ? lg / (1 + rate) : lg;
      if (rate > 0) {
        bg += b;
        iv += lg - b;
      } else {
        b0 += b;
      }
    }
    prev.count += 1;
    prev.base0 = round2(prev.base0 + b0);
    prev.baseGrav = round2(prev.baseGrav + bg);
    prev.iva = round2(prev.iva + iv);
    salesByClient.set(idNum, prev);
  }

  for (const inv of uploadedSales) {
    const idNum = inv.issuerRuc || '9999999999999';
    const prev = salesByClient.get(idNum) || {
      tpIdCliente: idNum.length === 13 && idNum !== '9999999999999' ? '04' : '07',
      idCliente: idNum,
      count: 0,
      base0: 0,
      baseGrav: 0,
      iva: 0,
    };
    prev.count += 1;
    prev.base0 = round2(prev.base0 + inv.subtotal0);
    prev.baseGrav = round2(prev.baseGrav + inv.subtotalTaxed);
    prev.iva = round2(prev.iva + inv.taxAmount);
    salesByClient.set(idNum, prev);
  }

  const ventasXml = Array.from(salesByClient.values())
    .map(
      (c) => `    <detalleVentas>
      <tpIdCliente>${c.tpIdCliente}</tpIdCliente>
      <idCliente>${escapeXml(c.idCliente)}</idCliente>
      <parteRelVtas>NO</parteRelVtas>
      <tipoComprobante>18</tipoComprobante>
      <tipoEmision>E</tipoEmision>
      <numeroComprobantes>${c.count}</numeroComprobantes>
      <baseNoGraIva>0.00</baseNoGraIva>
      <baseImponible>${c.base0.toFixed(2)}</baseImponible>
      <baseImpGrav>${c.baseGrav.toFixed(2)}</baseImpGrav>
      <montoIva>${c.iva.toFixed(2)}</montoIva>
      <montoIce>0.00</montoIce>
      <valorRetIva>0.00</valorRetIva>
      <valorRetRenta>0.00</valorRetRenta>
    </detalleVentas>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<iva>
  <TipoIDInformante>R</TipoIDInformante>
  <IdInformante>${escapeXml(state.config.ruc || 'PENDIENTE')}</IdInformante>
  <razonSocial>${escapeXml(state.config.legalName || state.config.businessName)}</razonSocial>
  <Anio>${escapeXml(anio || String(new Date().getFullYear()))}</Anio>
  <Mes>${escapeXml(mes || '01')}</Mes>
  <numEstabRuc>${escapeXml(state.config.establishmentCode || '001')}</numEstabRuc>
  <totalVentas>${(summary.salesTaxedBase + summary.salesZeroBase).toFixed(2)}</totalVentas>
  <codigoOperativo>IVA</codigoOperativo>
  <compras>
${comprasXml}
  </compras>
  <ventas>
${ventasXml}
  </ventas>
</iva>`;
}

// =========================================================================
// ERP CASCADE CRUD, AUDIT LOG, TABLES SPLIT/MOVE/MERGE & PAYROLL HELPERS
// =========================================================================

export function appendAuditLog(
  state: AppState,
  entry: {
    action: AuditLogEntry['action'];
    entity: string;
    detail: string;
    timestamp?: string;
  },
): AppState {
  const ts = entry.timestamp || new Date().toISOString();
  const nextLog: AuditLogEntry = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: ts,
    action: entry.action,
    entity: entry.entity,
    detail: entry.detail,
  };
  return {
    ...state,
    auditLogs: [nextLog, ...(state.auditLogs || [])].slice(0, 250),
  };
}

export function updateSalePaymentInState(
  state: AppState,
  saleId: string,
  patch: {
    cashPaid: number;
    transferPaid: number;
    cardPaid: number;
    fiadoAmount: number;
    bankName?: string;
    transferRef?: string;
    transferHolder?: string;
    transferMediaId?: string;
    transferStatus?: TransferVerificationStatus;
    transferNotes?: string;
  },
  nowIso: string = new Date().toISOString(),
): AppState {
  const target = state.sales.find((s) => s.id === saleId);
  if (!target || target.status === 'anulada') return state;

  const cashPaid = round2(Math.max(0, patch.cashPaid));
  const transferPaid = round2(Math.max(0, patch.transferPaid));
  const cardPaid = round2(Math.max(0, patch.cardPaid));
  const fiadoAmount = round2(Math.max(0, patch.fiadoAmount));
  const fiadoDelta = round2(fiadoAmount - target.fiadoAmount);

  const nextCustomers = state.customers.map((c) =>
    c.id === target.customerId && fiadoDelta !== 0
      ? { ...c, balance: round2(Math.max(0, c.balance + fiadoDelta)) }
      : c,
  );

  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const existingNonCustody = state.cashMovements.find(
    (m) => m.refId === saleId && !m.isCustodyDeposit,
  );
  const sessionId =
    existingNonCustody?.sessionId ||
    activeSession?.id ||
    state.cashSessions[0]?.id ||
    'session_default';

  const preservedMovements = state.cashMovements.filter(
    (m) => !(m.refId === saleId && !m.isCustodyDeposit),
  );
  const rebuiltMovements: CashMovement[] = [];

  if (cashPaid > 0) {
    rebuiltMovements.push({
      id: `cash_${saleId}_ef`,
      sessionId,
      createdAt: target.createdAt,
      direction: 'ingreso',
      origin: 'venta_contado',
      method: 'efectivo',
      amount: cashPaid,
      description: `Venta ${target.invoiceSequential} · ${target.customerName}`,
      isCustodyDeposit: false,
      refId: saleId,
    });
  }
  if (transferPaid > 0) {
    rebuiltMovements.push({
      id: `cash_${saleId}_tr`,
      sessionId,
      createdAt: target.createdAt,
      direction: 'ingreso',
      origin: 'venta_contado',
      method: 'transferencia',
      amount: transferPaid,
      description: `Venta ${target.invoiceSequential} · ${target.customerName}${patch.transferRef ? ` (Ref: ${patch.transferRef})` : ''}`,
      isCustodyDeposit: false,
      refId: saleId,
      bankName: patch.bankName || '',
      transferRef: patch.transferRef || '',
      transferMediaId: patch.transferMediaId || '',
      transferStatus: patch.transferStatus || 'pendiente',
    });
  }
  if (cardPaid > 0) {
    rebuiltMovements.push({
      id: `cash_${saleId}_tj`,
      sessionId,
      createdAt: target.createdAt,
      direction: 'ingreso',
      origin: 'venta_contado',
      method: 'tarjeta',
      amount: cardPaid,
      description: `Venta ${target.invoiceSequential} · ${target.customerName}`,
      isCustodyDeposit: false,
      refId: saleId,
    });
  }

  const nextSales = state.sales.map((s) =>
    s.id === saleId
      ? {
          ...s,
          cashPaid,
          transferPaid,
          cardPaid,
          fiadoAmount,
          bankName: transferPaid > 0 ? patch.bankName || '' : undefined,
          transferRef: transferPaid > 0 ? patch.transferRef || '' : undefined,
          transferHolder: transferPaid > 0 ? patch.transferHolder || '' : undefined,
          transferMediaId: transferPaid > 0 ? patch.transferMediaId || '' : undefined,
          transferStatus: transferPaid > 0 ? patch.transferStatus || 'pendiente' : undefined,
          transferNotes: transferPaid > 0 ? patch.transferNotes || '' : undefined,
        }
      : s,
  );

  return appendAuditLog(
    {
      ...state,
      sales: nextSales,
      customers: nextCustomers,
      cashMovements: [...rebuiltMovements, ...preservedMovements],
    },
    {
      action: 'editar',
      entity: 'Venta / Cobro',
      detail: `Actualizado pago de ${target.invoiceSequential} (Ef: ${formatUSD(cashPaid)}, Tr: ${formatUSD(transferPaid)}, Tj: ${formatUSD(cardPaid)}, Fiado: ${formatUSD(fiadoAmount)})`,
      timestamp: nowIso,
    },
  );
}

export function deleteSaleFromState(
  state: AppState,
  saleId: string,
  revertStockAndCash = true,
  nowIso: string = new Date().toISOString(),
): AppState {
  const target = state.sales.find((s) => s.id === saleId);
  if (!target) return state;

  let nextProducts = state.products.map((p) => ({ ...p }));
  let nextContainers = state.containers.map((c) => ({ ...c }));
  let nextCustomers = state.customers.map((c) => ({ ...c }));

  if (revertStockAndCash && target.status === 'completada') {
    const restoreProduct = (productId: string, units: number) => {
      const prod = nextProducts.find((p) => p.id === productId);
      if (prod) prod.stockUnits = round2(prod.stockUnits + units);
    };
    for (const item of target.items) {
      if (item.kind === 'combo') {
        const combo = state.combos.find((c) => c.id === item.refId);
        if (combo) {
          for (const ci of combo.items) {
            restoreProduct(ci.productId, ci.units * item.quantity);
          }
        }
      } else {
        restoreProduct(item.refId, item.unitsPerItem * item.quantity);
      }
      if (item.isReturnable && item.containerTypeId && item.containerQty > 0) {
        const cont = nextContainers.find((c) => c.id === item.containerTypeId);
        if (cont) {
          if (item.containerAction === 'trajo_vacio') {
            cont.emptyInStock = Math.max(0, cont.emptyInStock - item.containerQty);
          } else if (
            item.containerAction === 'dejo_deposito' ||
            item.containerAction === 'prestado'
          ) {
            cont.loanedToCustomers = Math.max(0, cont.loanedToCustomers - item.containerQty);
          }
        }
      }
    }
    if (target.fiadoAmount > 0) {
      nextCustomers = nextCustomers.map((c) =>
        c.id === target.customerId
          ? { ...c, balance: round2(Math.max(0, c.balance - target.fiadoAmount)) }
          : c,
      );
    }
  }

  return appendAuditLog(
    {
      ...state,
      products: nextProducts,
      containers: nextContainers,
      customers: nextCustomers,
      sales: state.sales.filter((s) => s.id !== saleId),
      cashMovements: revertStockAndCash
        ? state.cashMovements.filter((m) => m.refId !== saleId)
        : state.cashMovements,
      containerMovements: revertStockAndCash
        ? state.containerMovements.filter((cm) => cm.saleId !== saleId)
        : state.containerMovements,
    },
    {
      action: 'eliminar',
      entity: 'Venta',
      detail: `Eliminada venta ${target.invoiceSequential} (${formatUSD(target.total)})`,
      timestamp: nowIso,
    },
  );
}

export function splitTableBillInState(
  state: AppState,
  tableId: string,
  selectedQuantities: Record<string, number>,
  newTableName?: string,
  nowIso: string = new Date().toISOString(),
): { nextState: AppState; splitTable: RestaurantTable | null } {
  const source = (state.tables || []).find((t) => t.id === tableId);
  if (!source || source.items.length === 0) return { nextState: state, splitTable: null };

  const remainingItems: SaleLineItem[] = [];
  const movedItems: SaleLineItem[] = [];

  for (const item of source.items) {
    const reqMove = Math.min(Math.max(0, Math.floor(selectedQuantities[item.id] || 0)), item.quantity);
    if (reqMove > 0) {
      movedItems.push({
        ...item,
        id: `${item.id}_sp_${Math.random().toString(36).slice(2, 5)}`,
        quantity: reqMove,
      });
    }
    const rem = item.quantity - reqMove;
    if (rem > 0) {
      remainingItems.push({ ...item, quantity: rem });
    }
  }

  if (movedItems.length === 0 || remainingItems.length === 0) {
    return { nextState: state, splitTable: null };
  }

  const splitId = `tbl_split_${Date.now()}`;
  const splitTable: RestaurantTable = {
    id: splitId,
    name: newTableName || `${source.name} (Cuenta 2)`,
    zoneId: source.zoneId,
    capacity: source.capacity,
    status: 'por_cobrar',
    customerId: source.customerId,
    serverName: source.serverName,
    openedAt: source.openedAt || nowIso,
    discount: 0,
    items: movedItems,
    notes: `Dividida de ${source.name}`,
  };

  const nextTables = [
    ...(state.tables || []).map((t) =>
      t.id === tableId ? { ...t, items: remainingItems } : t,
    ),
    splitTable,
  ];

  return {
    nextState: appendAuditLog(
      { ...state, tables: nextTables },
      {
        action: 'editar',
        entity: 'Mesa',
        detail: `Cuenta dividida: ${source.name} -> ${splitTable.name}`,
        timestamp: nowIso,
      },
    ),
    splitTable,
  };
}

export function moveTableOrderInState(
  state: AppState,
  sourceTableId: string,
  targetTableId: string,
  nowIso: string = new Date().toISOString(),
): AppState {
  if (sourceTableId === targetTableId) return state;
  const tables = state.tables || [];
  const source = tables.find((t) => t.id === sourceTableId);
  const target = tables.find((t) => t.id === targetTableId);
  if (!source || !target || target.items.length > 0) return state;

  const nextTables = tables.map((t) => {
    if (t.id === targetTableId) {
      return {
        ...t,
        status: source.status === 'libre' ? ('ocupada' as const) : source.status,
        customerId: source.customerId,
        customerName: source.customerName || '',
        serverName: source.serverName,
        openedAt: source.openedAt || nowIso,
        discount: source.discount || 0,
        discountType: source.discountType,
        items: source.items,
        notes: source.notes,
      };
    }
    if (t.id === sourceTableId) {
      return {
        ...t,
        status: 'libre' as const,
        customerId: '',
        customerName: '',
        serverName: undefined,
        openedAt: undefined,
        discount: 0,
        items: [],
        notes: '',
      };
    }
    return t;
  });

  return appendAuditLog(
    { ...state, tables: nextTables },
    {
      action: 'editar',
      entity: 'Mesa',
      detail: `Pedido trasladado de ${source.name} a ${target.name}`,
      timestamp: nowIso,
    },
  );
}

export function mergeTablesInState(
  state: AppState,
  sourceTableId: string,
  targetTableId: string,
  nowIso: string = new Date().toISOString(),
): AppState {
  if (sourceTableId === targetTableId) return state;
  const tables = state.tables || [];
  const source = tables.find((t) => t.id === sourceTableId);
  const target = tables.find((t) => t.id === targetTableId);
  if (!source || !target) return state;

  const mergedItems = [...target.items.map((i) => ({ ...i }))];
  for (const sItem of source.items) {
    const match = mergedItems.find(
      (i) =>
        i.kind === sItem.kind &&
        i.refId === sItem.refId &&
        i.presentationLabel === sItem.presentationLabel &&
        i.containerAction === sItem.containerAction &&
        (i.note || '') === (sItem.note || ''),
    );
    if (match) {
      match.quantity += sItem.quantity;
    } else {
      mergedItems.push({ ...sItem });
    }
  }

  const nextTables = tables.map((t) => {
    if (t.id === targetTableId) {
      return {
        ...t,
        status: mergedItems.length > 0 ? ('ocupada' as const) : t.status,
        customerName: t.customerName || source.customerName || '',
        openedAt: t.openedAt || source.openedAt || nowIso,
        items: mergedItems,
        notes: [t.notes, source.notes].filter(Boolean).join(' · '),
      };
    }
    if (t.id === sourceTableId) {
      return {
        ...t,
        status: 'libre' as const,
        customerId: '',
        customerName: '',
        serverName: undefined,
        openedAt: undefined,
        discount: 0,
        items: [],
        notes: '',
      };
    }
    return t;
  });

  return appendAuditLog(
    { ...state, tables: nextTables },
    {
      action: 'editar',
      entity: 'Mesa',
      detail: `Mesas unificadas: ${source.name} -> ${target.name}`,
      timestamp: nowIso,
    },
  );
}

export function updatePurchaseInState(
  state: AppState,
  purchaseId: string,
  updated: Purchase,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = state.purchases.find((p) => p.id === purchaseId);
  if (!prev) return state;

  const nextProducts = state.products.map((p) => ({ ...p }));
  // Reverse old item stock
  for (const it of prev.items) {
    const prod = nextProducts.find((p) => p.id === it.productId);
    if (prod) prod.stockUnits = round2(prod.stockUnits - it.quantityUnits);
  }
  // Apply new item stock
  for (const it of updated.items) {
    const prod = nextProducts.find((p) => p.id === it.productId);
    if (prod) {
      prod.stockUnits = round2(prod.stockUnits + it.quantityUnits);
      prod.unitCost = round2(it.unitCost);
    }
  }

  const prevOwed = Math.max(0, round2(prev.total - prev.paidAmount));
  const nextOwed = Math.max(0, round2(updated.total - updated.paidAmount));

  const nextSuppliers = state.suppliers.map((s) => {
    let bal = s.balance;
    if (s.id === prev.supplierId) bal = round2(Math.max(0, bal - prevOwed));
    if (s.id === updated.supplierId) bal = round2(bal + nextOwed);
    return bal !== s.balance ? { ...s, balance: bal } : s;
  });

  let nextCashMovements = state.cashMovements.filter((m) => m.refId !== purchaseId);
  if (updated.paidAmount > 0) {
    const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
    const sessionId = activeSession?.id || state.cashSessions[0]?.id || 'session_default';
    nextCashMovements = [
      {
        id: `cash_pur_${purchaseId}`,
        sessionId,
        createdAt: updated.createdAt,
        direction: 'egreso',
        origin: 'pago_proveedor',
        method: updated.paymentMethod || 'efectivo',
        amount: updated.paidAmount,
        description: `Compra a ${updated.supplierName}`,
        isCustodyDeposit: false,
        refId: purchaseId,
        bankName: updated.bankName || '',
        transferRef: updated.transferRef || '',
        transferMediaId: updated.transferMediaId || '',
        transferStatus: updated.transferStatus || 'verificado',
      },
      ...nextCashMovements,
    ];
  }

  return appendAuditLog(
    {
      ...state,
      products: nextProducts,
      suppliers: nextSuppliers,
      purchases: state.purchases.map((p) => (p.id === purchaseId ? updated : p)),
      cashMovements: nextCashMovements,
    },
    {
      action: 'editar',
      entity: 'Compra',
      detail: `Editada compra a ${updated.supplierName} (${formatUSD(updated.total)})`,
      timestamp: nowIso,
    },
  );
}

export function deletePurchaseFromState(
  state: AppState,
  purchaseId: string,
  revertStock = true,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = state.purchases.find((p) => p.id === purchaseId);
  if (!prev) return state;

  const nextProducts = state.products.map((p) => ({ ...p }));
  if (revertStock) {
    for (const it of prev.items) {
      const prod = nextProducts.find((p) => p.id === it.productId);
      if (prod) prod.stockUnits = round2(Math.max(0, prod.stockUnits - it.quantityUnits));
    }
  }

  const prevOwed = Math.max(0, round2(prev.total - prev.paidAmount));
  const nextSuppliers = state.suppliers.map((s) =>
    s.id === prev.supplierId
      ? { ...s, balance: round2(Math.max(0, s.balance - prevOwed)) }
      : s,
  );

  return appendAuditLog(
    {
      ...state,
      products: nextProducts,
      suppliers: nextSuppliers,
      purchases: state.purchases.filter((p) => p.id !== purchaseId),
      cashMovements: state.cashMovements.filter((m) => m.refId !== purchaseId),
    },
    {
      action: 'eliminar',
      entity: 'Compra',
      detail: `Eliminada compra a ${prev.supplierName} (${formatUSD(prev.total)})`,
      timestamp: nowIso,
    },
  );
}

export function updateExpenseInState(
  state: AppState,
  expenseId: string,
  updated: ExpenseOrInvestment,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = state.expenses.find((e) => e.id === expenseId);
  if (!prev) return state;

  const hasCashMovement = state.cashMovements.some((m) => m.refId === expenseId);
  const nextCashMovements = hasCashMovement
    ? state.cashMovements.map((m) =>
        m.refId === expenseId
          ? {
              ...m,
              createdAt: updated.createdAt,
              method: updated.method,
              amount: updated.amount,
              description: `${updated.kind === 'gasto' ? 'Gasto' : 'Inversión'}: ${updated.description}`,
              bankName: updated.bankName || '',
              transferRef: updated.transferRef || '',
              transferMediaId: updated.transferMediaId || '',
              transferStatus: updated.transferStatus || 'verificado',
            }
          : m,
      )
    : state.cashMovements;

  return appendAuditLog(
    {
      ...state,
      expenses: state.expenses.map((e) => (e.id === expenseId ? updated : e)),
      cashMovements: nextCashMovements,
    },
    {
      action: 'editar',
      entity: updated.kind === 'gasto' ? 'Gasto Operativo' : 'Inversión',
      detail: `Editado ${updated.description} (${formatUSD(updated.amount)})`,
      timestamp: nowIso,
    },
  );
}

export function deleteExpenseFromState(
  state: AppState,
  expenseId: string,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = state.expenses.find((e) => e.id === expenseId);
  if (!prev) return state;

  return appendAuditLog(
    {
      ...state,
      expenses: state.expenses.filter((e) => e.id !== expenseId),
      cashMovements: state.cashMovements.filter((m) => m.refId !== expenseId),
    },
    {
      action: 'eliminar',
      entity: prev.kind === 'gasto' ? 'Gasto Operativo' : 'Inversión',
      detail: `Eliminado ${prev.description} (${formatUSD(prev.amount)})`,
      timestamp: nowIso,
    },
  );
}

export function updateCustomerPaymentInState(
  state: AppState,
  paymentId: string,
  updated: CustomerPayment,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = state.customerPayments.find((p) => p.id === paymentId);
  if (!prev) return state;

  const delta = round2(updated.amount - prev.amount);
  const nextCustomers = state.customers.map((c) =>
    c.id === prev.customerId
      ? { ...c, balance: round2(Math.max(0, c.balance - delta)) }
      : c,
  );

  const nextCashMovements = state.cashMovements.map((m) =>
    m.refId === paymentId
      ? {
          ...m,
          amount: updated.amount,
          method: updated.method,
          createdAt: updated.createdAt,
          bankName: updated.bankName || '',
          transferRef: updated.transferRef || '',
          transferMediaId: updated.transferMediaId || '',
          transferStatus: updated.transferStatus || 'verificado',
        }
      : m,
  );

  return appendAuditLog(
    {
      ...state,
      customers: nextCustomers,
      customerPayments: state.customerPayments.map((p) => (p.id === paymentId ? updated : p)),
      cashMovements: nextCashMovements,
    },
    {
      action: 'editar',
      entity: 'Abono Cliente',
      detail: `Editado abono de ${formatUSD(prev.amount)} a ${formatUSD(updated.amount)}`,
      timestamp: nowIso,
    },
  );
}

export function deleteCustomerPaymentFromState(
  state: AppState,
  paymentId: string,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = state.customerPayments.find((p) => p.id === paymentId);
  if (!prev) return state;

  const nextCustomers = state.customers.map((c) =>
    c.id === prev.customerId ? { ...c, balance: round2(c.balance + prev.amount) } : c,
  );

  return appendAuditLog(
    {
      ...state,
      customers: nextCustomers,
      customerPayments: state.customerPayments.filter((p) => p.id !== paymentId),
      cashMovements: state.cashMovements.filter((m) => m.refId !== paymentId),
    },
    {
      action: 'eliminar',
      entity: 'Abono Cliente',
      detail: `Anulado abono de ${formatUSD(prev.amount)}`,
      timestamp: nowIso,
    },
  );
}

export function deleteCashMovementFromState(
  state: AppState,
  movementId: string,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = state.cashMovements.find((m) => m.id === movementId);
  if (!prev) return state;
  return appendAuditLog(
    {
      ...state,
      cashMovements: state.cashMovements.filter((m) => m.id !== movementId),
    },
    {
      action: 'eliminar',
      entity: 'Movimiento de Caja',
      detail: `Eliminado movimiento "${prev.description}" (${formatUSD(prev.amount)})`,
      timestamp: nowIso,
    },
  );
}

export function applyPayrollPaymentToState(
  state: AppState,
  payment: PayrollPayment,
  settlePendingAdvanceIds: string[] = [],
): AppState {
  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const sessionId = activeSession?.id || state.cashSessions[0]?.id || 'session_default';

  const shouldCreateCashMovement =
    payment.type !== 'descuento' &&
    payment.amount > 0 &&
    ((payment.method === 'efectivo' && payment.deductFromCashDrawer) ||
      payment.method === 'transferencia');

  const nextCashMovements = shouldCreateCashMovement
    ? [
        {
          id: `cash_pay_${payment.id}`,
          sessionId,
          createdAt: payment.createdAt,
          direction: 'egreso' as const,
          origin: 'pago_empleado' as const,
          method: payment.method,
          amount: round2(payment.amount),
          description: `Pago nómina: ${payment.employeeName} · ${payment.concept}`,
          isCustodyDeposit: false,
          refId: payment.id,
          ...(payment.method === 'transferencia'
            ? {
                bankName: payment.bankName || '',
                transferRef: payment.transferRef || '',
                transferMediaId: payment.transferMediaId || '',
                transferStatus: payment.transferStatus || 'verificado',
              }
            : {}),
        },
        ...state.cashMovements,
      ]
    : state.cashMovements;

  const existingPayments = (state.payrollPayments || []).map((p) =>
    settlePendingAdvanceIds.includes(p.id) ? { ...p, advanceSettled: true } : p,
  );

  return appendAuditLog(
    {
      ...state,
      payrollPayments: [payment, ...existingPayments],
      cashMovements: nextCashMovements,
    },
    {
      action: 'crear',
      entity: 'Nómina / Empleados',
      detail: `${payment.type.toUpperCase()} a ${payment.employeeName}: ${formatUSD(payment.amount)} (${payment.method})`,
      timestamp: payment.createdAt,
    },
  );
}

export function updatePayrollPaymentInState(
  state: AppState,
  paymentId: string,
  updated: PayrollPayment,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = (state.payrollPayments || []).find((p) => p.id === paymentId);
  if (!prev) return state;

  const activeSession = state.cashSessions.find((s) => s.status === 'abierta');
  const sessionId = activeSession?.id || state.cashSessions[0]?.id || 'session_default';

  let nextCashMovements = state.cashMovements.filter((m) => m.refId !== paymentId);
  const shouldHaveMovement =
    updated.type !== 'descuento' &&
    updated.amount > 0 &&
    ((updated.method === 'efectivo' && updated.deductFromCashDrawer) ||
      updated.method === 'transferencia');

  if (shouldHaveMovement) {
    nextCashMovements = [
      {
        id: `cash_pay_${updated.id}`,
        sessionId,
        createdAt: updated.createdAt,
        direction: 'egreso',
        origin: 'pago_empleado',
        method: updated.method,
        amount: round2(updated.amount),
        description: `Pago nómina: ${updated.employeeName} · ${updated.concept}`,
        isCustodyDeposit: false,
        refId: updated.id,
        ...(updated.method === 'transferencia'
          ? {
              bankName: updated.bankName || '',
              transferRef: updated.transferRef || '',
              transferMediaId: updated.transferMediaId || '',
              transferStatus: updated.transferStatus || 'verificado',
            }
          : {}),
      },
      ...nextCashMovements,
    ];
  }

  return appendAuditLog(
    {
      ...state,
      payrollPayments: (state.payrollPayments || []).map((p) =>
        p.id === paymentId ? updated : p,
      ),
      cashMovements: nextCashMovements,
    },
    {
      action: 'editar',
      entity: 'Nómina / Empleados',
      detail: `Editado pago de ${updated.employeeName}: ${formatUSD(updated.amount)}`,
      timestamp: nowIso,
    },
  );
}

export function deletePayrollPaymentFromState(
  state: AppState,
  paymentId: string,
  nowIso: string = new Date().toISOString(),
): AppState {
  const prev = (state.payrollPayments || []).find((p) => p.id === paymentId);
  if (!prev) return state;

  return appendAuditLog(
    {
      ...state,
      payrollPayments: (state.payrollPayments || []).filter((p) => p.id !== paymentId),
      cashMovements: state.cashMovements.filter((m) => m.refId !== paymentId),
    },
    {
      action: 'eliminar',
      entity: 'Nómina / Empleados',
      detail: `Eliminado pago de ${prev.employeeName} (${formatUSD(prev.amount)})`,
      timestamp: nowIso,
    },
  );
}

export function computePayrollMetrics(
  state: AppState,
  nowIso: string = new Date().toISOString(),
): {
  activeEmployeesCount: number;
  monthlyPayrollTotal: number;
  pendingAdvancesTotal: number;
  pendingAdvanceByEmployee: Record<string, number>;
} {
  const monthPrefix = nowIso.slice(0, 7);
  const employees = state.employees || [];
  const payments = state.payrollPayments || [];

  const activeEmployeesCount = employees.filter((e) => e.status === 'activo').length;
  const monthlyPayrollTotal = round2(
    payments
      .filter((p) => p.type !== 'descuento' && (p.date || p.createdAt).slice(0, 7) === monthPrefix)
      .reduce((acc, p) => acc + p.amount, 0),
  );

  const pendingAdvanceByEmployee: Record<string, number> = {};
  let pendingAdvancesTotal = 0;
  for (const p of payments) {
    if (p.type === 'anticipo' && !p.advanceSettled) {
      pendingAdvanceByEmployee[p.employeeId] = round2(
        (pendingAdvanceByEmployee[p.employeeId] || 0) + p.amount,
      );
      pendingAdvancesTotal = round2(pendingAdvancesTotal + p.amount);
    }
  }

  return {
    activeEmployeesCount,
    monthlyPayrollTotal,
    pendingAdvancesTotal,
    pendingAdvanceByEmployee,
  };
}

export const DEFAULT_BANK_NAMES = [
  'Banco Pichincha',
  'Banco Guayaquil',
  'Produbanco',
  'Banco del Pacífico',
  'Banco Bolivariano',
  'DeUna / Banca Móvil',
];

export function resolveBusinessBankNames(state: AppState): string[] {
  const configured = (state.config.bankAccounts || [])
    .filter((b) => b.active && b.bankName.trim())
    .map((b) =>
      b.accountNumber.trim()
        ? `${b.bankName.trim()} (${b.accountType || 'Cta.'} ${b.accountNumber.trim()})`
        : b.bankName.trim(),
    );
  return configured.length > 0 ? configured : DEFAULT_BANK_NAMES;
}

const ALL_MODULES: ModuleId[] = [
  'dashboard',
  'pos',
  'cash',
  'inventory',
  'combos',
  'containers',
  'suppliers',
  'purchases',
  'employees',
  'customers',
  'transfers',
  'reports',
  'billing',
  'settings',
];

export function getAllowedModulesForRole(role?: StaffSystemRole): ModuleId[] {
  if (!role || role === 'Administrador') return ALL_MODULES;
  if (role === 'Cajero') {
    return [
      'dashboard',
      'pos',
      'cash',
      'inventory',
      'combos',
      'containers',
      'customers',
      'transfers',
      'billing',
    ];
  }
  return ['dashboard', 'pos', 'combos', 'customers'];
}

export function updateSaleDetailsInState(
  state: AppState,
  saleId: string,
  patch: {
    customerName?: string;
    customerIdNumber?: string;
    customerId?: string;
    mode?: SaleMode;
    serverName?: string;
    notes?: string;
    cashPaid: number;
    transferPaid: number;
    cardPaid: number;
    fiadoAmount: number;
    bankName?: string;
    transferRef?: string;
    transferHolder?: string;
    transferMediaId?: string;
    transferStatus?: TransferVerificationStatus;
    transferNotes?: string;
  },
  nowIso: string = new Date().toISOString(),
): AppState {
  const target = state.sales.find((s) => s.id === saleId);
  if (!target || target.status === 'anulada') return state;

  const updatedPaymentState = updateSalePaymentInState(
    state,
    saleId,
    {
      cashPaid: patch.cashPaid,
      transferPaid: patch.transferPaid,
      cardPaid: patch.cardPaid,
      fiadoAmount: patch.fiadoAmount,
      bankName: patch.bankName,
      transferRef: patch.transferRef,
      transferHolder: patch.transferHolder,
      transferMediaId: patch.transferMediaId,
      transferStatus: patch.transferStatus,
      transferNotes: patch.transferNotes,
    },
    nowIso,
  );

  const nextCustomerName = (patch.customerName ?? target.customerName).trim() || target.customerName;
  const nextCustomerId = patch.customerId ?? target.customerId;
  const nextCustomerIdNum = (patch.customerIdNumber ?? target.customerIdNumber).trim();

  return {
    ...updatedPaymentState,
    sales: updatedPaymentState.sales.map((s) =>
      s.id === saleId
        ? {
            ...s,
            customerId: nextCustomerId,
            customerName: nextCustomerName,
            customerIdNumber: nextCustomerIdNum,
            mode: patch.mode ?? s.mode,
            serverName: patch.serverName !== undefined ? patch.serverName : s.serverName,
            notes: patch.notes !== undefined ? patch.notes : s.notes,
          }
        : s,
    ),
    cashMovements: updatedPaymentState.cashMovements.map((m) =>
      m.refId === saleId && !m.isCustodyDeposit
        ? {
            ...m,
            description: `Venta ${target.invoiceSequential} · ${nextCustomerName}${
              m.method === 'transferencia' && patch.transferRef ? ` (Ref: ${patch.transferRef})` : ''
            }`,
          }
        : m,
    ),
  };
}


