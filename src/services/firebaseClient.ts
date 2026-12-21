import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { INITIAL_PRODUCTS } from '../data/seedData';
import type {
  AppState,
  CashSession,
  Customer,
  Employee,
  ExpenseOrInvestment,
  MediaAsset,
  Product,
  RestaurantTable,
  Sale,
} from '../types/domain';
import { clearDeletedTableId, loadDeletedTableIds, markTableIdDeleted } from './storage';

/**
 * Proyecto Firebase fijo de Barcito de Diana (sin Firebase Auth; acceso por PIN numérico).
 * Utiliza caché local persistente multi-pestaña en Firestore.
 */
export const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyC_RvozP-nY-ikTica7QvMFH8sH11COL9E',
  authDomain: 'barcito-diana.firebaseapp.com',
  projectId: 'barcito-diana',
  storageBucket: 'barcito-diana.firebasestorage.app',
  messagingSenderId: '478037336732',
  appId: '1:478037336732:web:d08fb389e4b06f28290359',
  measurementId: 'G-Q598D3D7Z0',
} as const;

export const FIRESTORE_COLLECTIONS = {
  productos: 'productos',
  mesas: 'mesas',
  ventas: 'ventas',
  cierres_caja: 'cierres_caja',
  fiados: 'fiados',
  gastos: 'gastos',
  empleados: 'empleados',
  comprobantes: 'comprobantes',
  configuracion: 'configuracion',
} as const;

export interface FirebaseDiagnosticError {
  code: string;
  message: string;
  projectId: string;
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;
let firestoreUnavailable = false;

function getRuntimeDb(): Firestore | null {
  if (cachedDb) return cachedDb;
  if (firestoreUnavailable) return null;

  try {
    cachedApp = getApps().length ? getApp() : initializeApp(DEFAULT_FIREBASE_CONFIG);
  } catch (err) {
    console.warn('No se pudo inicializar Firebase App; operando en modo local:', err);
    firestoreUnavailable = true;
    return null;
  }

  try {
    cachedDb = initializeFirestore(cachedApp, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
    return cachedDb;
  } catch {
    try {
      cachedDb = getFirestore(cachedApp);
      return cachedDb;
    } catch (err) {
      console.warn('No se pudo inicializar Firestore; operando en modo local:', err);
      firestoreUnavailable = true;
      return null;
    }
  }
}

export function getActiveFirebaseProjectInfo(): {
  projectId: string;
  authDomain: string;
} {
  return {
    projectId: DEFAULT_FIREBASE_CONFIG.projectId,
    authDomain: DEFAULT_FIREBASE_CONFIG.authDomain,
  };
}

export function formatFirebaseErrorDiagnostic(error: unknown): FirebaseDiagnosticError {
  const errObj = (error && typeof error === 'object' ? error : {}) as {
    code?: unknown;
    message?: unknown;
  };
  const code =
    typeof errObj.code === 'string' && errObj.code ? errObj.code : 'firestore/error';
  const message =
    error instanceof Error
      ? error.message
      : typeof errObj.message === 'string'
        ? errObj.message
        : String(error);
  return {
    code,
    message,
    projectId: DEFAULT_FIREBASE_CONFIG.projectId,
  };
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `doc_${Date.now()}`;
}

function stripUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefined(v);
    }
  }
  return out as T;
}

function mapProductToDoc(p: Product, fallbackOrder: number): Record<string, unknown> {
  return stripUndefined({
    id: sanitizeId(p.id),
    name: p.name.slice(0, 160),
    brand: p.brand.slice(0, 120),
    category: String(p.category).slice(0, 60),
    subCategory: p.subCategory.slice(0, 80),
    sku: p.sku.slice(0, 60),
    unitId: p.unitId,
    unitLabel: p.unitLabel,
    isReturnable: Boolean(p.isReturnable),
    containerTypeId: p.containerTypeId || '',
    unitCost: Number(p.unitCost) || 0,
    priceTakeaway: Number(p.priceTakeaway) || 0,
    priceLocal: Number(p.priceLocal) || 0,
    taxRate: Number(p.taxRate) || 0,
    stockUnits: Number(p.stockUnits) || 0,
    minStockUnits: Number(p.minStockUnits) || 0,
    presentations: (p.presentations || []).slice(0, 12),
    imageUrl:
      p.imageUrl && !p.imageUrl.startsWith('data:') ? p.imageUrl.slice(0, 400) : undefined,
    mediaId: p.mediaId ? p.mediaId.slice(0, 128) : undefined,
    orden: typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : fallbackOrder,
    order: typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : fallbackOrder,
    active: Boolean(p.active),
  });
}

function mapTableToDoc(t: RestaurantTable): Record<string, unknown> {
  return stripUndefined({
    id: sanitizeId(t.id),
    name: t.name.slice(0, 100),
    zoneId: (t.zoneId || 'zone_salon').slice(0, 80),
    capacity: Math.max(1, Number(t.capacity) || 4),
    status: t.status || 'libre',
    customerId: t.customerId || '',
    customerName: (t.customerName || '').slice(0, 120),
    serverName: t.serverName,
    openedAt: t.openedAt,
    discount: Number(t.discount) || 0,
    discountType: t.discountType,
    items: (t.items || []).slice(0, 100),
    notes: (t.notes || '').slice(0, 400),
  });
}

/**
 * Seeds the 15 initial products ONLY if the Firestore `productos` collection is completely empty.
 * Never overwrites existing products, prices, or stock.
 */
export async function seedInitialProductsIfEmpty(): Promise<boolean> {
  const db = getRuntimeDb();
  if (!db) return false;
  try {
    const snap = await getDocs(
      query(collection(db, FIRESTORE_COLLECTIONS.productos), limit(1)),
    );
    if (!snap.empty) return false;

    const batch = writeBatch(db);
    INITIAL_PRODUCTS.forEach((p, idx) => {
      batch.set(
        doc(db, FIRESTORE_COLLECTIONS.productos, sanitizeId(p.id)),
        mapProductToDoc(p, idx),
      );
    });
    await batch.commit();
    return true;
  } catch (err) {
    console.warn('No se pudo verificar/sembrar productos iniciales:', formatFirebaseErrorDiagnostic(err));
    return false;
  }
}

/**
 * Immediately deletes a table document from Firestore `mesas/{id}` AND records it locally
 * so no in-flight snapshot can ever resurrect it.
 */
export async function deleteTableFromFirestore(tableId: string): Promise<void> {
  markTableIdDeleted(tableId);
  const db = getRuntimeDb();
  if (!db) return;
  try {
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.mesas, sanitizeId(tableId)));
  } catch (err) {
    console.warn('Eliminación de mesa pendiente localmente:', formatFirebaseErrorDiagnostic(err));
  }
}

export async function saveTableToFirestore(table: RestaurantTable): Promise<void> {
  clearDeletedTableId(table.id);
  const db = getRuntimeDb();
  if (!db) return;
  try {
    await setDoc(
      doc(db, FIRESTORE_COLLECTIONS.mesas, sanitizeId(table.id)),
      mapTableToDoc(table),
    );
  } catch (err) {
    console.warn('Guardado de mesa pendiente localmente:', formatFirebaseErrorDiagnostic(err));
  }
}

/**
 * Persists custom display order (`orden`: 0, 1, 2, ...) for products in a single writeBatch.
 */
export async function saveProductsOrderBatch(products: Product[]): Promise<void> {
  const db = getRuntimeDb();
  if (!db) {
    throw new Error('Firestore no está disponible en este momento.');
  }
  const batch = writeBatch(db);
  products.forEach((p, idx) => {
    const ref = doc(db, FIRESTORE_COLLECTIONS.productos, sanitizeId(p.id));
    batch.set(
      ref,
      {
        ...mapProductToDoc({ ...p, order: idx }, idx),
        orden: idx,
        order: idx,
      },
      { merge: true },
    );
  });
  await batch.commit();
}

const knownDocIds: Record<string, Set<string>> = {};

async function syncCollectionSlice<T extends { id: string }>(
  db: Firestore,
  colName: string,
  items: T[],
  mapFn: (item: T, idx: number) => Record<string, unknown>,
  skipDeleteIds?: Set<string>,
): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const nextIds = new Set<string>();
  const prevIds = knownDocIds[colName] || new Set<string>();

  items.slice(0, 200).forEach((item, idx) => {
    const cleanId = sanitizeId(item.id);
    if (skipDeleteIds?.has(item.id) || skipDeleteIds?.has(cleanId)) return;
    nextIds.add(cleanId);
    ops.push((b) =>
      b.set(doc(db, colName, cleanId), mapFn(item, idx), { merge: true }),
    );
  });

  for (const staleId of prevIds) {
    if (!nextIds.has(staleId)) {
      ops.push((b) => b.delete(doc(db, colName, staleId)));
    }
  }

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const apply of ops.slice(i, i + 400)) apply(batch);
    await batch.commit();
  }

  knownDocIds[colName] = nextIds;
}

/**
 * Syncs full application state across the 9 top-level Firestore collections.
 * Safe against table resurrection by honoring deleted table IDs.
 */
export async function syncStateToFirestore(state: AppState): Promise<void> {
  const db = getRuntimeDb();
  if (!db) return;
  const deletedTableIds = loadDeletedTableIds();

  // 1. productos
  await syncCollectionSlice(
    db,
    FIRESTORE_COLLECTIONS.productos,
    state.products,
    (p, idx) => mapProductToDoc(p, idx),
  );

  // 2. mesas (never re-writes deleted tables)
  await syncCollectionSlice(
    db,
    FIRESTORE_COLLECTIONS.mesas,
    state.tables.filter((t) => !deletedTableIds.has(t.id)),
    (t) => mapTableToDoc(t),
    deletedTableIds,
  );

  // 3. ventas (most recent 150)
  await syncCollectionSlice(
    db,
    FIRESTORE_COLLECTIONS.ventas,
    state.sales.slice(0, 150),
    (s) => stripUndefined({ ...s, id: sanitizeId(s.id) }) as unknown as Record<string, unknown>,
  );

  // 4. cierres_caja
  await syncCollectionSlice(
    db,
    FIRESTORE_COLLECTIONS.cierres_caja,
    state.cashSessions.slice(0, 120),
    (cs) => stripUndefined({ ...cs, id: sanitizeId(cs.id) }) as unknown as Record<string, unknown>,
  );

  // 5. fiados (customers with credit balances / profiles)
  await syncCollectionSlice(
    db,
    FIRESTORE_COLLECTIONS.fiados,
    state.customers.slice(0, 200),
    (c) => stripUndefined({ ...c, id: sanitizeId(c.id) }) as unknown as Record<string, unknown>,
  );

  // 6. gastos
  await syncCollectionSlice(
    db,
    FIRESTORE_COLLECTIONS.gastos,
    state.expenses.slice(0, 200),
    (e) => stripUndefined({ ...e, id: sanitizeId(e.id) }) as unknown as Record<string, unknown>,
  );

  // 7. empleados
  await syncCollectionSlice(
    db,
    FIRESTORE_COLLECTIONS.empleados,
    (state.employees || []).slice(0, 100),
    (emp) => stripUndefined({ ...emp, id: sanitizeId(emp.id) }) as unknown as Record<string, unknown>,
  );

  // 9. configuracion/app (stores global settings + auxiliary ERP slices without exceeding 1MB)
  const auxPayload = stripUndefined({
    config: state.config,
    categories: state.categories,
    units: state.units,
    zones: state.zones,
    combos: state.combos,
    openTabs: state.openTabs,
    cashMovements: state.cashMovements.slice(0, 250),
    containers: state.containers,
    containerMovements: state.containerMovements.slice(0, 150),
    customerPayments: state.customerPayments.slice(0, 200),
    suppliers: state.suppliers,
    purchases: state.purchases.slice(0, 120),
    purchasePayments: state.purchasePayments.slice(0, 120),
    stockMovements: state.stockMovements.slice(0, 200),
    payrollPayments: (state.payrollPayments || []).slice(0, 150),
    uploadedInvoices: (state.uploadedInvoices || []).slice(0, 50).map((inv) => ({
      ...inv,
      fileDataUrl:
        inv.fileDataUrl && inv.fileDataUrl.length < 20000 ? inv.fileDataUrl : undefined,
    })),
    sriDeclarations: (state.sriDeclarations || []).slice(0, 60),
    auditLogs: (state.auditLogs || []).slice(0, 80),
    updatedAt: state.config.updatedAt || new Date().toISOString(),
  });

  const serializedAux = JSON.stringify(auxPayload);
  if (serializedAux.length <= 920000) {
    await setDoc(doc(db, FIRESTORE_COLLECTIONS.configuracion, 'app'), auxPayload);
  } else {
    await setDoc(
      doc(db, FIRESTORE_COLLECTIONS.configuracion, 'app'),
      stripUndefined({
        config: state.config,
        categories: state.categories,
        units: state.units,
        zones: state.zones,
        combos: state.combos,
        updatedAt: state.config.updatedAt || new Date().toISOString(),
      }),
    );
  }
}

export interface RealtimePatchCallbacks {
  onPatch: (patch: Partial<AppState>, source: string) => void;
  onError: (err: unknown) => void;
  onSynced?: () => void;
}

/**
 * Subscribes to all operational Firestore collections in real time (no auth required).
 */
export function subscribeAllCollectionsRealtime(callbacks: RealtimePatchCallbacks): () => void {
  const db = getRuntimeDb();
  if (!db) {
    return () => undefined;
  }
  const unsubs: Array<() => void> = [];

  const handleErr = (err: unknown) => {
    callbacks.onError(err);
  };

  // configuracion/app
  unsubs.push(
    onSnapshot(
      doc(db, FIRESTORE_COLLECTIONS.configuracion, 'app'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<AppState>;
        callbacks.onPatch(data, 'configuracion');
        callbacks.onSynced?.();
      },
      handleErr,
    ),
  );

  // productos (sorted ascending by `orden` / `order`)
  unsubs.push(
    onSnapshot(
      collection(db, FIRESTORE_COLLECTIONS.productos),
      (snap) => {
        if (snap.empty) return;
        const ids = new Set<string>();
        const list: Product[] = snap.docs
          .map((d) => {
            ids.add(d.id);
            const raw = d.data() as Product & { orden?: number };
            const ord =
              typeof raw.orden === 'number'
                ? raw.orden
                : typeof raw.order === 'number'
                  ? raw.order
                  : 9999;
            return { ...raw, id: raw.id || d.id, order: ord };
          })
          .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));
        knownDocIds[FIRESTORE_COLLECTIONS.productos] = ids;
        callbacks.onPatch({ products: list }, 'productos');
        callbacks.onSynced?.();
      },
      handleErr,
    ),
  );

  // mesas (filters out locally deleted IDs to avoid resurrection)
  unsubs.push(
    onSnapshot(
      collection(db, FIRESTORE_COLLECTIONS.mesas),
      (snap) => {
        const deletedIds = loadDeletedTableIds();
        const ids = new Set<string>();
        const list: RestaurantTable[] = [];
        for (const d of snap.docs) {
          if (deletedIds.has(d.id)) continue;
          const raw = d.data() as RestaurantTable;
          if (deletedIds.has(raw.id || d.id)) continue;
          ids.add(d.id);
          list.push({
            ...raw,
            id: raw.id || d.id,
            customerId: raw.customerId || '',
            customerName: typeof raw.customerName === 'string' ? raw.customerName : '',
            items: Array.isArray(raw.items) ? raw.items : [],
            notes: raw.notes || '',
          });
        }
        knownDocIds[FIRESTORE_COLLECTIONS.mesas] = ids;
        list.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
        callbacks.onPatch({ tables: list }, 'mesas');
        callbacks.onSynced?.();
      },
      handleErr,
    ),
  );

  // ventas
  unsubs.push(
    onSnapshot(
      query(collection(db, FIRESTORE_COLLECTIONS.ventas), limit(150)),
      (snap) => {
        if (snap.empty) return;
        const ids = new Set<string>();
        const list: Sale[] = snap.docs
          .map((d) => {
            ids.add(d.id);
            const raw = d.data() as Sale;
            return { ...raw, id: raw.id || d.id };
          })
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        knownDocIds[FIRESTORE_COLLECTIONS.ventas] = ids;
        callbacks.onPatch({ sales: list }, 'ventas');
      },
      handleErr,
    ),
  );

  // cierres_caja
  unsubs.push(
    onSnapshot(
      query(collection(db, FIRESTORE_COLLECTIONS.cierres_caja), limit(120)),
      (snap) => {
        if (snap.empty) return;
        const ids = new Set<string>();
        const list: CashSession[] = snap.docs
          .map((d) => {
            ids.add(d.id);
            const raw = d.data() as CashSession;
            return { ...raw, id: raw.id || d.id };
          })
          .sort((a, b) => (b.openedAt || '').localeCompare(a.openedAt || ''));
        knownDocIds[FIRESTORE_COLLECTIONS.cierres_caja] = ids;
        callbacks.onPatch({ cashSessions: list }, 'cierres_caja');
      },
      handleErr,
    ),
  );

  // fiados (customers)
  unsubs.push(
    onSnapshot(
      query(collection(db, FIRESTORE_COLLECTIONS.fiados), limit(200)),
      (snap) => {
        if (snap.empty) return;
        const ids = new Set<string>();
        const list: Customer[] = snap.docs.map((d) => {
          ids.add(d.id);
          const raw = d.data() as Customer;
          return { ...raw, id: raw.id || d.id };
        });
        knownDocIds[FIRESTORE_COLLECTIONS.fiados] = ids;
        callbacks.onPatch({ customers: list }, 'fiados');
      },
      handleErr,
    ),
  );

  // gastos
  unsubs.push(
    onSnapshot(
      query(collection(db, FIRESTORE_COLLECTIONS.gastos), limit(200)),
      (snap) => {
        if (snap.empty) return;
        const ids = new Set<string>();
        const list: ExpenseOrInvestment[] = snap.docs
          .map((d) => {
            ids.add(d.id);
            const raw = d.data() as ExpenseOrInvestment;
            return { ...raw, id: raw.id || d.id };
          })
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        knownDocIds[FIRESTORE_COLLECTIONS.gastos] = ids;
        callbacks.onPatch({ expenses: list }, 'gastos');
      },
      handleErr,
    ),
  );

  // empleados
  unsubs.push(
    onSnapshot(
      query(collection(db, FIRESTORE_COLLECTIONS.empleados), limit(100)),
      (snap) => {
        if (snap.empty) return;
        const ids = new Set<string>();
        const list: Employee[] = snap.docs.map((d) => {
          ids.add(d.id);
          const raw = d.data() as Employee;
          return { ...raw, id: raw.id || d.id };
        });
        knownDocIds[FIRESTORE_COLLECTIONS.empleados] = ids;
        callbacks.onPatch({ employees: list }, 'empleados');
      },
      handleErr,
    ),
  );

  return () => {
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // ignore unsubscribe errors
      }
    }
  };
}

/**
 * Stores transfer proofs / product images / business logo inside `comprobantes` collection.
 */
export async function saveMediaToFirestore(asset: MediaAsset): Promise<void> {
  const db = getRuntimeDb();
  if (!db) return;
  try {
    const cleanId = sanitizeId(asset.id);
    if (asset.dataUrl.length > 900000) return;
    await setDoc(doc(db, FIRESTORE_COLLECTIONS.comprobantes, cleanId), {
      id: cleanId,
      kind: asset.kind,
      mimeType: asset.mimeType,
      dataUrl: asset.dataUrl,
      createdAt: asset.createdAt,
      ownerId: asset.ownerId || '',
    });
  } catch (err) {
    console.warn('No se pudo respaldar comprobante en Firestore:', formatFirebaseErrorDiagnostic(err));
  }
}

export async function loadMediaFromFirestore(mediaId: string): Promise<MediaAsset | null> {
  const db = getRuntimeDb();
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, FIRESTORE_COLLECTIONS.comprobantes, sanitizeId(mediaId)));
    if (!snap.exists()) return null;
    return snap.data() as MediaAsset;
  } catch {
    return null;
  }
}

export async function deleteMediaFromFirestore(mediaId: string): Promise<void> {
  const db = getRuntimeDb();
  if (!db) return;
  try {
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.comprobantes, sanitizeId(mediaId)));
  } catch {
    // ignore
  }
}
