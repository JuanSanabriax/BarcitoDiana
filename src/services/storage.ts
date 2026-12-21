import {
  createBlankState,
  createInitialState,
  DEFAULT_CATEGORIES,
  DEFAULT_PIN_HASH,
  DEFAULT_UNITS,
  DEFAULT_ZONES,
} from '../data/seedData';
import type { AppState, RestaurantTable } from '../types/domain';
import { getDefaultProductImage } from '../utils/productImages';

const STORAGE_KEY = 'barcito_diana_state_v2';
const FIRST_USE_KEY = 'barcito_diana_first_use_v1';
const DELETED_TABLES_KEY = 'barcito_diana_deleted_tables_v1';

export function getLocalTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadPersistedFirstUseAt(): string {
  try {
    const existing = localStorage.getItem(FIRST_USE_KEY);
    if (existing) return existing;
    const now = new Date().toISOString();
    localStorage.setItem(FIRST_USE_KEY, now);
    return now;
  } catch {
    return new Date().toISOString();
  }
}

export function savePersistedFirstUseAt(iso: string): void {
  try {
    localStorage.setItem(FIRST_USE_KEY, iso);
  } catch {
    // ignore storage quota errors
  }
}

export function loadDeletedTableIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_TABLES_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markTableIdDeleted(tableId: string): void {
  try {
    const next = loadDeletedTableIds();
    next.add(tableId);
    localStorage.setItem(DELETED_TABLES_KEY, JSON.stringify(Array.from(next).slice(-200)));
  } catch {
    // ignore
  }
}

export function clearDeletedTableId(tableId: string): void {
  try {
    const next = loadDeletedTableIds();
    if (next.delete(tableId)) {
      localStorage.setItem(DELETED_TABLES_KEY, JSON.stringify(Array.from(next)));
    }
  } catch {
    // ignore
  }
}

/**
 * Resets leftover customer names from a previous operating day so every new day starts clean.
 * Does NOT delete tables or alter items; clears customerName/customerId on empty or stale tables.
 */
export function resetTableCustomerNamesForNewDay(
  state: AppState,
  todayKey: string = getLocalTodayKey(),
): { state: AppState; didReset: boolean } {
  if (state.config.lastOperationDate === todayKey) {
    return { state, didReset: false };
  }

  let changed = false;
  const nextTables = (state.tables || []).map((t) => {
    const openedDay = t.openedAt ? t.openedAt.slice(0, 10) : '';
    const isStaleDay = Boolean(openedDay && openedDay < todayKey);
    const hasLeftoverCustomer = Boolean(t.customerName?.trim() || t.customerId);
    if (hasLeftoverCustomer && (t.items.length === 0 || isStaleDay)) {
      changed = true;
      return {
        ...t,
        customerId: '',
        customerName: '',
        status: t.items.length === 0 ? ('libre' as const) : t.status,
        ...(t.items.length === 0 ? { openedAt: undefined, notes: '', discount: 0 } : {}),
      };
    }
    return t;
  });

  return {
    didReset: changed || state.config.lastOperationDate !== todayKey,
    state: {
      ...state,
      config: {
        ...state.config,
        lastOperationDate: todayKey,
      },
      tables: changed ? nextTables : state.tables,
    },
  };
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
  const deletedIds = loadDeletedTableIds();

  // Critical fix: NEVER resurrect deleted tables from openTabs when `raw.tables` is already defined (even if empty []).
  let tables: RestaurantTable[];
  if (Array.isArray(raw.tables)) {
    tables = raw.tables
      .filter((t) => t && t.id && !deletedIds.has(t.id))
      .map((t) => ({
        ...t,
        customerId: t.customerId || '',
        customerName: typeof t.customerName === 'string' ? t.customerName : '',
        items: Array.isArray(t.items) ? t.items : [],
        notes: t.notes || '',
      }));
  } else if (rawTabs.length > 0) {
    const defaultZoneId = zones[0]?.id || 'zone_salon';
    tables = rawTabs
      .filter((t) => t && t.id && !deletedIds.has(t.id))
      .map((t) => ({
        id: t.id,
        name: t.label,
        zoneId: defaultZoneId,
        capacity: 4,
        status: t.items && t.items.length > 0 ? 'ocupada' : 'libre',
        customerId: t.customerId || '',
        customerName: '',
        openedAt: t.openedAt,
        items: Array.isArray(t.items) ? t.items : [],
        notes: t.notes || '',
      }));
  } else {
    tables = [];
  }

  const products = (Array.isArray(raw.products) ? raw.products : [])
    .filter((p): p is NonNullable<typeof p> => Boolean(p && typeof p === 'object' && p.id))
    .map((p, idx) => ({
      ...p,
      name: typeof p.name === 'string' ? p.name : 'Producto',
      brand: typeof p.brand === 'string' ? p.brand : '',
      subCategory: typeof p.subCategory === 'string' ? p.subCategory : '',
      sku: typeof p.sku === 'string' ? p.sku : '',
      order: typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : idx,
      imageUrl: p.imageUrl || getDefaultProductImage(p),
      presentations: Array.isArray(p.presentations) && p.presentations.length > 0
        ? p.presentations
        : [{ id: 'u', label: 'Unidad', units: 1 }],
    }));

  const resolvedPinHash =
    typeof raw.config?.pinHash === 'string' && raw.config.pinHash.trim().length > 0
      ? raw.config.pinHash.trim()
      : DEFAULT_PIN_HASH;

  const firstUseAt =
    typeof raw.config?.firstUseAt === 'string' && raw.config.firstUseAt
      ? raw.config.firstUseAt
      : loadPersistedFirstUseAt();

  const normalized: AppState = {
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
      pinEnabled: true,
      pinHash: resolvedPinHash,
      darkMode:
        typeof raw.config?.darkMode === 'boolean' ? raw.config.darkMode : true,
      firstUseAt,
      guideDismissed: Boolean(raw.config?.guideDismissed),
      guideMinimizedDate:
        typeof raw.config?.guideMinimizedDate === 'string'
          ? raw.config.guideMinimizedDate
          : undefined,
      lastOperationDate:
        typeof raw.config?.lastOperationDate === 'string'
          ? raw.config.lastOperationDate
          : getLocalTodayKey(),
      posTablesLayout: raw.config?.posTablesLayout === 'top' ? 'top' : 'sidebar',
    },
    categories,
    units,
    zones,
    tables,
    products,
    combos: Array.isArray(raw.combos) ? raw.combos : [],
    sales: Array.isArray(raw.sales) ? raw.sales : [],
    openTabs: rawTabs.filter((t) => t && t.id && !deletedIds.has(t.id)),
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

  return normalized;
}

export function loadLocalState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialState();
      initial.config.firstUseAt = loadPersistedFirstUseAt();
      initial.config.lastOperationDate = getLocalTodayKey();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      } catch {
        // ignore quota errors
      }
      return initial;
    }
    const parsed = normalizeState(JSON.parse(raw) as Partial<AppState>);
    const { state: cleaned } = resetTableCustomerNamesForNewDay(parsed);
    return cleaned;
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

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 960,
  quality = 0.72,
): Promise<string> {
  try {
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.readAsDataURL(file);
    });
    if (!rawDataUrl.startsWith('data:image/')) return rawDataUrl;

    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxWidth || height > maxWidth) {
            if (width >= height) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            } else {
              width = Math.round((width * maxWidth) / height);
              height = maxWidth;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });
  } catch {
    return '';
  }
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error('No se pudo descargar archivo:', err);
  }
}
