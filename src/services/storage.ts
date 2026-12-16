import { createEmptyState } from '../data/seedData';
import type { AppState } from '../types/domain';

const STORAGE_KEY = 'barcito_diana_state_v2';
const CUSTOM_FIREBASE_KEY = 'barcito_diana_custom_firebase_v1';

export interface CustomFirebaseCredentials {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  firestoreDatabaseId?: string;
}

export function normalizeState(raw: Partial<AppState> | null | undefined): AppState {
  const fallback = createEmptyState();
  if (!raw || typeof raw !== 'object') return fallback;
  return {
    ...fallback,
    ...raw,
    config: {
      ...fallback.config,
      ...(raw.config || {}),
      businessName: raw.config?.businessName || 'Barcito de Diana',
      defaultTaxRate:
        typeof raw.config?.defaultTaxRate === 'number' && Number.isFinite(raw.config.defaultTaxRate)
          ? raw.config.defaultTaxRate
          : null,
      pinHash: typeof raw.config?.pinHash === 'string' ? raw.config.pinHash : '',
    },
    products: Array.isArray(raw.products) ? raw.products : [],
    combos: Array.isArray(raw.combos) ? raw.combos : [],
    sales: Array.isArray(raw.sales) ? raw.sales : [],
    openTabs: Array.isArray(raw.openTabs) ? raw.openTabs : [],
    cashSessions: Array.isArray(raw.cashSessions) ? raw.cashSessions : [],
    cashMovements: Array.isArray(raw.cashMovements) ? raw.cashMovements : [],
    containers: Array.isArray(raw.containers) ? raw.containers : [],
    containerMovements: Array.isArray(raw.containerMovements) ? raw.containerMovements : [],
    customers: Array.isArray(raw.customers) ? raw.customers : [],
    customerPayments: Array.isArray(raw.customerPayments) ? raw.customerPayments : [],
    suppliers: Array.isArray(raw.suppliers) ? raw.suppliers : [],
    purchases: Array.isArray(raw.purchases) ? raw.purchases : [],
    purchasePayments: Array.isArray(raw.purchasePayments) ? raw.purchasePayments : [],
    expenses: Array.isArray(raw.expenses) ? raw.expenses : [],
    stockMovements: Array.isArray(raw.stockMovements) ? raw.stockMovements : [],
    uploadedInvoices: Array.isArray(raw.uploadedInvoices) ? raw.uploadedInvoices : [],
    sriDeclarations: Array.isArray(raw.sriDeclarations) ? raw.sriDeclarations : [],
  };
}

export function loadLocalState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const blank = createEmptyState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(blank));
      return blank;
    }
    return normalizeState(JSON.parse(raw) as Partial<AppState>);
  } catch {
    return createEmptyState();
  }
}

export function saveLocalState(state: AppState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.error('No se pudo guardar en almacenamiento local:', err);
    return false;
  }
}

export function loadCustomFirebaseConfig(): CustomFirebaseCredentials | null {
  try {
    const raw = localStorage.getItem(CUSTOM_FIREBASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomFirebaseCredentials>;
    if (!parsed.apiKey || !parsed.projectId || !parsed.appId || !parsed.authDomain) return null;
    return parsed as CustomFirebaseCredentials;
  } catch {
    return null;
  }
}

export function saveCustomFirebaseConfig(cfg: CustomFirebaseCredentials | null): void {
  try {
    if (!cfg) {
      localStorage.removeItem(CUSTOM_FIREBASE_KEY);
    } else {
      localStorage.setItem(CUSTOM_FIREBASE_KEY, JSON.stringify(cfg));
    }
  } catch (err) {
    console.error('No se pudo guardar configuración de Firebase:', err);
  }
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
