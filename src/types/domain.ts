export type ProductCategory = 'cerveza' | 'licor' | 'bebida';
export type SaleMode = 'llevar' | 'local';
export type PaymentMethod = 'efectivo' | 'transferencia' | 'tarjeta';
export type CostingMethod = 'weighted_avg' | 'last_cost';
export type SriEnvironment = 'pruebas' | 'produccion';
export type IdentificationType = 'cedula' | 'ruc' | 'pasaporte' | 'consumidor_final';
export type InvoiceStatus = 'borrador' | 'pendiente' | 'autorizada' | 'anulada' | 'error';
export type ReturnableAction = 'none' | 'trajo_vacio' | 'dejo_deposito' | 'prestado';
export type SaveStatus = 'guardado_local' | 'publicado_nube' | 'guardando' | 'error_conexion';

export type ModuleId =
  | 'dashboard'
  | 'pos'
  | 'cash'
  | 'inventory'
  | 'containers'
  | 'customers'
  | 'purchases'
  | 'billing'
  | 'reports'
  | 'settings';

export interface ProductPresentation {
  id: string;
  label: string;
  units: number;
  priceTakeaway?: number;
  priceLocal?: number;
}

export interface Product {
  id: string;
  name: string;
  brand: string;
  category: ProductCategory;
  subCategory: string;
  sku: string;
  isReturnable: boolean;
  containerTypeId: string;
  unitCost: number;
  priceTakeaway: number;
  priceLocal: number;
  taxRate: number; // e.g., 0.15 for 15%, 0 for 0%
  stockUnits: number;
  minStockUnits: number;
  presentations: ProductPresentation[];
  active: boolean;
}

export interface ComboItem {
  productId: string;
  units: number;
}

export interface Combo {
  id: string;
  name: string;
  priceTakeaway: number;
  priceLocal: number;
  taxRate: number;
  items: ComboItem[];
  active: boolean;
}

export interface SaleLineItem {
  id: string;
  kind: 'product' | 'combo';
  refId: string;
  name: string;
  category: ProductCategory | 'combo';
  presentationLabel: string;
  unitsPerItem: number;
  quantity: number;
  unitPrice: number; // tax-included retail price
  unitCost: number;
  taxRate: number;
  isReturnable: boolean;
  containerTypeId: string;
  containerAction: ReturnableAction;
  containerQty: number;
  containerDepositUnit: number;
}

export interface Sale {
  id: string;
  createdAt: string;
  mode: SaleMode;
  tabLabel: string;
  customerId: string;
  customerName: string;
  customerIdType: IdentificationType;
  customerIdNumber: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  items: SaleLineItem[];
  subtotal: number; // base imponible before tax
  discount: number;
  taxTotal: number;
  total: number; // net product total (excluding custody deposits)
  totalCost: number;
  cashPaid: number;
  transferPaid: number;
  cardPaid: number;
  fiadoAmount: number;
  containerDepositAmount: number; // tracked as custody, NOT revenue
  changeGiven: number;
  status: 'completada' | 'anulada';
  invoiceStatus: InvoiceStatus;
  invoiceSequential: string;
  accessKey: string;
  voidedAt?: string;
  voidReason?: string;
}

export interface OpenTab {
  id: string;
  label: string;
  customerId: string;
  openedAt: string;
  items: SaleLineItem[];
  notes: string;
}

export interface CashSession {
  id: string;
  openedAt: string;
  closedAt?: string;
  openingAmount: number;
  expectedCash?: number;
  countedCash?: number;
  difference?: number;
  status: 'abierta' | 'cerrada';
  notes?: string;
}

export type CashOrigin =
  | 'apertura'
  | 'venta_contado'
  | 'abono_fiado'
  | 'deposito_envase'
  | 'pago_proveedor'
  | 'devolucion_envase'
  | 'gasto_menor'
  | 'retiro_dueno'
  | 'anulacion';

export interface CashMovement {
  id: string;
  sessionId: string;
  createdAt: string;
  direction: 'ingreso' | 'egreso';
  origin: CashOrigin;
  method: PaymentMethod;
  amount: number;
  description: string;
  isCustodyDeposit: boolean;
  refId?: string;
}

export interface ContainerType {
  id: string;
  name: string;
  depositValue: number;
  emptyInStock: number;
  loanedToCustomers: number;
  owedToSuppliers: number;
}

export interface ContainerMovement {
  id: string;
  containerTypeId: string;
  customerId: string;
  customerName: string;
  createdAt: string;
  kind: 'deposito' | 'prestamo' | 'devolucion_cliente' | 'devolucion_proveedor';
  quantity: number;
  depositAmount: number;
  settled: boolean;
  saleId?: string;
  notes?: string;
}

export interface CustomerPayment {
  id: string;
  customerId: string;
  createdAt: string;
  amount: number;
  method: PaymentMethod;
  notes: string;
}

export interface Customer {
  id: string;
  name: string;
  idType: IdentificationType;
  idNumber: string;
  phone: string;
  email: string;
  address: string;
  creditLimit: number;
  balance: number;
  lastDueDate?: string;
}

export interface Supplier {
  id: string;
  name: string;
  ruc: string;
  phone: string;
  email?: string;
  address?: string;
  balance: number;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  quantityUnits: number;
  unitCost: number;
  totalCost: number;
}

export interface PurchasePayment {
  id: string;
  purchaseId: string;
  supplierId: string;
  createdAt: string;
  amount: number;
  method: PaymentMethod;
  notes: string;
}

export interface Purchase {
  id: string;
  supplierId: string;
  supplierName: string;
  createdAt: string;
  dueDate: string;
  paymentType: 'contado' | 'credito';
  paymentMethod?: PaymentMethod;
  total: number;
  paidAmount: number;
  items: PurchaseItem[];
  notes?: string;
}

export interface ExpenseOrInvestment {
  id: string;
  kind: 'gasto' | 'inversion';
  category: string;
  description: string;
  amount: number;
  method: PaymentMethod;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  createdAt: string;
  type: 'entrada' | 'venta' | 'combo' | 'merma' | 'anulacion';
  quantityDelta: number;
  unitCost: number;
  reason: string;
}

export interface StoreConfig {
  businessName: string;
  legalName: string;
  ruc: string;
  mainAddress: string;
  branchAddress: string;
  establishmentCode: string;
  emissionPointCode: string;
  nextSequential: number;
  sriEnvironment: SriEnvironment;
  costingMethod: CostingMethod;
  defaultTaxRate: number | null; // null until configured by the owner (never hardcoded)
  pinEnabled: boolean;
  pinHash: string; // SHA-256 hex digest of 4-digit PIN
  darkMode: boolean;
  updatedAt: string;
}

export type UploadedInvoiceDirection = 'compra' | 'venta' | 'nota_credito';
export type SriDeclarationStatus = 'borrador' | 'declarado' | 'pagado';

export interface UploadedInvoice {
  id: string;
  direction: UploadedInvoiceDirection;
  issueDate: string; // YYYY-MM-DD
  issuerRuc: string;
  issuerName: string;
  invoiceNumber: string;
  accessKey: string;
  authorizationNumber: string;
  subtotal0: number;
  subtotalTaxed: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  sustento: string;
  fileName: string;
  fileMimeType: string;
  fileSize: number;
  fileDataUrl?: string;
  xmlContent?: string;
  notes?: string;
  uploadedAt: string;
}

export interface SriDeclaration {
  id: string;
  period: string; // YYYY-MM
  formCode: '104';
  salesTaxedBase: number;
  salesZeroBase: number;
  salesTaxAmount: number;
  purchasesTaxedBase: number;
  purchasesZeroBase: number;
  purchasesTaxAmount: number;
  prevTaxCredit: number;
  withholdingTax: number;
  taxPayable: number;
  nextTaxCredit: number;
  status: SriDeclarationStatus;
  sriReceiptNumber: string;
  filedAt: string;
  notes?: string;
}

export interface AppState {
  config: StoreConfig;
  products: Product[];
  combos: Combo[];
  sales: Sale[];
  openTabs: OpenTab[];
  cashSessions: CashSession[];
  cashMovements: CashMovement[];
  containers: ContainerType[];
  containerMovements: ContainerMovement[];
  customers: Customer[];
  customerPayments: CustomerPayment[];
  suppliers: Supplier[];
  purchases: Purchase[];
  purchasePayments: PurchasePayment[];
  expenses: ExpenseOrInvestment[];
  stockMovements: StockMovement[];
  uploadedInvoices: UploadedInvoice[];
  sriDeclarations: SriDeclaration[];
}
