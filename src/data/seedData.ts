import type { AppState } from '../types/domain';

export function createEmptyState(): AppState {
  const now = new Date().toISOString();
  return {
    config: {
      businessName: 'Barcito de Diana',
      legalName: '',
      ruc: '',
      mainAddress: '',
      branchAddress: '',
      establishmentCode: '001',
      emissionPointCode: '001',
      nextSequential: 1,
      sriEnvironment: 'pruebas',
      costingMethod: 'weighted_avg',
      defaultTaxRate: null,
      pinEnabled: false,
      pinHash: '',
      darkMode: false,
      updatedAt: now,
    },
    products: [],
    combos: [],
    sales: [],
    openTabs: [],
    cashSessions: [],
    cashMovements: [],
    containers: [],
    containerMovements: [],
    customers: [],
    customerPayments: [],
    suppliers: [],
    purchases: [],
    purchasePayments: [],
    expenses: [],
    stockMovements: [],
    uploadedInvoices: [],
    sriDeclarations: [],
  };
}
