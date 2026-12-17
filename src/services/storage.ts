import {
  createBlankState,
  createInitialState,
  DEFAULT_CATEGORIES,
  DEFAULT_UNITS,
  DEFAULT_ZONES,
} from '../data/seedData';
import type { AppState, RestaurantTable } from '../types/domain';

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
  const fallback = createBlankState();
  if (!raw || typeof raw !== 'object') return fallback;

  const zones =
    Array.isArray(raw.zones) && raw.zones.length > 0
      ? raw.zones
      : DEFAULT_ZONES.map((z) => ({ ...z }));

  const categories =
    Array.isArray(raw.categories) && raw.categories.length > 0
      ? raw.categories
      : DEFAULT_CATEGORIES.map((c) => ({ ...c }));

  const units =
    Array.isArray(raw.units) && raw.units.length > 0
      ? raw.units
      : DEFAULT_UNITS.map((u) => ({ ...u }));

  const rawTabs = Array.isArray(raw.openTabs) ? raw.openTabs : [];
  let tables: RestaurantTable[] = Array.isArray(raw.tables) ? raw.tables : [];

  // Backward-compatible migration: preserve existing openTabs as RestaurantTable entries if tables is missing
  if (tables.length === 0 && rawTabs.length > 0) {
    const defaultZoneId = zones[0]?.id || 'zone_salon';
    tables = rawTabs.map((t) => ({
      id: t.id,
      name: t.label,
      zoneId: defaultZoneId,
      capacity: 4,
      status: t.items && t.items.length > 0 ? 'ocupada' : 'libre',
      customerId: t.customerId || '',
      openedAt: t.openedAt,
      items: Array.isArray(t.items) ? t.items : [],
      notes: t.notes || '',
    }));
  }

  return {
    ...fallback,
    ...raw,
    config: {
      ...fallback.config,
      ...(raw.config || {}),
      businessName: raw.config?.businessName || 'Barcito de Diana',
      phone: typeof raw.config?.phone === 'string' ? raw.config.phone : '',
      bankAccounts: Array.isArray(raw.config?.bankAccounts) ? raw.config.bankAccounts : [],
      receiptFooter:
        typeof raw.config?.receiptFooter === 'string'
          ? raw.config.receiptFooter
          : fallback.config.receiptFooter,
      supportContact:
        typeof raw.config?.supportContact === 'string' ? raw.config.supportContact : '',
      quickPinRolesEnabled: Boolean(raw.config?.quickPinRolesEnabled),
      defaultTaxRate:
        typeof raw.config?.defaultTaxRate === 'number' && Number.isFinite(raw.config.defaultTaxRate)
          ? raw.config.defaultTaxRate
          : null,
      pinHash: typeof raw.config?.pinHash === 'string' ? raw.config.pinHash : '',
    },
    categories,
    units,
    zones,
    tables,
    products: Array.isArray(raw.products) ? raw.products : [],
    combos: Array.isArray(raw.combos) ? raw.combos : [],
    sales: Array.isArray(raw.sales) ? raw.sales : [],
    openTabs: rawTabs,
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
    employees: Array.isArray(raw.employees) ? raw.employees : [],
    payrollPayments: Array.isArray(raw.payrollPayments) ? raw.payrollPayments : [],
    uploadedInvoices: Array.isArray(raw.uploadedInvoices) ? raw.uploadedInvoices : [],
    sriDeclarations: Array.isArray(raw.sriDeclarations) ? raw.sriDeclarations : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
  };
}

export function loadLocalState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return normalizeState(JSON.parse(raw) as Partial<AppState>);
  } catch {
    return createInitialState();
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
