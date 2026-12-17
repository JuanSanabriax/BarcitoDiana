import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import type { AppState, MediaAsset } from '../types/domain';
import { loadCustomFirebaseConfig, normalizeState } from './storage';

/**
 * Proyecto Firebase fijo principal de Barcito de Diana (multidispositivo).
 * Se usa por defecto en cualquier PC, tablet o celular sin pedir configuración previa.
 */
export const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyC_RvozP-nY-ikTica7QvMFH8sH11COL9E',
  authDomain: 'barcito-diana.firebaseapp.com',
  projectId: 'barcito-diana',
  appId: '1:478037336732:web:a5350b7aceb6d002290359',
} as const;

export interface FirebaseDiagnosticError {
  code: string;
  message: string;
  hostname: string;
  authDomain: string;
  projectId: string;
}

export type RemoteLoadResult =
  | { status: 'found'; state: AppState }
  | { status: 'missing' }
  | { status: 'no_snapshot' };

interface ActiveFirebaseRuntime {
  app: FirebaseApp;
  db: Firestore;
  auth: Auth;
  isCustom: boolean;
  projectId: string;
  authDomain: string;
}

function createRuntime(): ActiveFirebaseRuntime {
  const custom = typeof window !== 'undefined' ? loadCustomFirebaseConfig() : null;
  const activeConfig = custom
    ? {
        apiKey: custom.apiKey,
        authDomain: custom.authDomain,
        projectId: custom.projectId,
        storageBucket: custom.storageBucket || '',
        messagingSenderId: custom.messagingSenderId || '',
        appId: custom.appId,
      }
    : { ...DEFAULT_FIREBASE_CONFIG };

  const appName = custom ? `barcito-custom-${custom.projectId}` : '[DEFAULT]';
  const existing = getApps().find((a) => a.name === appName);
  const app =
    existing || initializeApp(activeConfig, appName === '[DEFAULT]' ? undefined : appName);

  const databaseId = custom ? custom.firestoreDatabaseId || '(default)' : '(default)';

  let db: Firestore;
  try {
    db = initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId === '(default)' ? undefined : databaseId,
    );
  } catch {
    db =
      databaseId && databaseId !== '(default)'
        ? getFirestore(app, databaseId)
        : getFirestore(app);
  }

  const auth = getAuth(app);

  return {
    app,
    db,
    auth,
    isCustom: Boolean(custom),
    projectId: activeConfig.projectId,
    authDomain: activeConfig.authDomain,
  };
}

let runtime: ActiveFirebaseRuntime = createRuntime();
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const knownSubcolIds = new Map<string, Map<string, Set<string>>>();
const loadedSubcolsByUid = new Map<string, Set<string>>();

export function refreshFirebaseRuntime(): ActiveFirebaseRuntime {
  knownSubcolIds.clear();
  loadedSubcolsByUid.clear();
  runtime = createRuntime();
  return runtime;
}

export function isUsingCustomFirebase(): boolean {
  return runtime.isCustom;
}

export function getActiveFirebaseProjectInfo(): {
  projectId: string;
  authDomain: string;
  isCustom: boolean;
  hostname: string;
} {
  return {
    projectId: runtime.projectId,
    authDomain: runtime.authDomain,
    isCustom: runtime.isCustom,
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  };
}

export function getFirebaseAuth(): Auth {
  return runtime.auth;
}

export function formatFirebaseErrorDiagnostic(error: unknown): FirebaseDiagnosticError {
  const errObj = (error && typeof error === 'object' ? error : {}) as {
    code?: unknown;
    message?: unknown;
  };
  let code = typeof errObj.code === 'string' && errObj.code ? errObj.code : 'unknown';
  let message =
    error instanceof Error
      ? error.message
      : typeof errObj.message === 'string'
        ? errObj.message
        : String(error);

  try {
    const parsed = JSON.parse(message) as { error?: string; code?: string };
    if (parsed && typeof parsed.error === 'string') {
      message = parsed.error;
    }
    if (parsed && typeof parsed.code === 'string') {
      code = parsed.code;
    }
  } catch {
    // not JSON
  }

  const codeMatch = message.match(/\((auth\/[a-z0-9-]+|firestore\/[a-z0-9-]+|permission-denied)\)/i);
  if (code === 'unknown' && codeMatch) {
    code = codeMatch[1];
  }

  return {
    code,
    message,
    hostname: typeof window !== 'undefined' ? window.location.hostname : 'server',
    authDomain: runtime.authDomain,
    projectId: runtime.projectId,
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  code?: string;
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = runtime.auth.currentUser;
  const errObj = (error && typeof error === 'object' ? error : {}) as { code?: unknown };
  const errInfo: FirestoreErrorInfo = {
    code: typeof errObj.code === 'string' ? errObj.code : 'firestore/error',
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(runtime.db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase configuration offline or unreachable.');
    }
    return false;
  }
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(runtime.auth, callback);
}

export async function checkRedirectSignIn(): Promise<User | null> {
  try {
    const res = await getRedirectResult(runtime.auth);
    return res?.user || null;
  } catch (err) {
    const diag = formatFirebaseErrorDiagnostic(err);
    throw new Error(`[${diag.code}] ${diag.message}`);
  }
}

export async function signInWithGoogle(): Promise<User | 'redirect'> {
  try {
    const result = await signInWithPopup(runtime.auth, googleProvider);
    return result.user;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const shouldFallbackToRedirect =
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/cancelled-popup-request';

    if (shouldFallbackToRedirect) {
      await signInWithRedirect(runtime.auth, googleProvider);
      return 'redirect';
    }
    throw err;
  }
}

export async function signOutUser(): Promise<void> {
  knownSubcolIds.clear();
  loadedSubcolsByUid.clear();
  await signOut(runtime.auth);
}

function sanitizeId(id: string): string {
  return String(id || 'item_1').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'item_1';
}

function safeStr(value: unknown, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

function getUtf8ByteLength(str: string): number {
  return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(str).length : str.length * 2;
}

function sanitizeFirestoreValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (Array.isArray(value)) {
    return value
      .map((entry) => sanitizeFirestoreValue(entry))
      .filter((entry) => entry !== undefined);
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const cleaned = sanitizeFirestoreValue(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return undefined;
}

function sanitizeFirestoreMap(obj: Record<string, unknown>): Record<string, unknown> {
  return (sanitizeFirestoreValue(obj) as Record<string, unknown>) || {};
}

async function ensureKnownSubcolIds(
  uid: string,
  subcols: string[],
): Promise<{ bySubcol: Map<string, Set<string>>; loadedSubcols: Set<string> }> {
  let bySubcol = knownSubcolIds.get(uid);
  if (!bySubcol) {
    bySubcol = new Map();
    knownSubcolIds.set(uid, bySubcol);
  }
  let loadedSubcols = loadedSubcolsByUid.get(uid);
  if (!loadedSubcols) {
    loadedSubcols = new Set();
    loadedSubcolsByUid.set(uid, loadedSubcols);
  }

  const missing = subcols.filter((s) => !loadedSubcols!.has(s));
  if (missing.length > 0) {
    await Promise.all(
      missing.map(async (subcol) => {
        try {
          const snap = await getDocs(collection(runtime.db, 'stores', uid, subcol));
          bySubcol!.set(
            subcol,
            new Set(snap.docs.map((d) => d.id)),
          );
          loadedSubcols!.add(subcol);
        } catch {
          // Do not mark as loaded so we never delete remote docs blindly
        }
      }),
    );
  }

  return { bySubcol, loadedSubcols };
}

export async function syncStateToFirestore(state: AppState): Promise<void> {
  const uid = runtime.auth.currentUser?.uid;
  if (!uid) return;

  const storePath = `stores/${uid}`;
  const subcolNames = [
    'products',
    'combos',
    'containers',
    'customers',
    'suppliers',
    'sales',
    'cashSessions',
    'cashMovements',
    'purchases',
    'expenses',
  ];

  try {
    const { bySubcol: knownMap, loadedSubcols } = await ensureKnownSubcolIds(uid, subcolNames);
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    const storeRef = doc(runtime.db, 'stores', uid);
    const serialized = JSON.stringify(state);
    const byteLength = getUtf8ByteLength(serialized);

    const storePayload: Record<string, unknown> = {
      ownerId: uid,
      businessName: safeStr(state.config.businessName || 'Barcito de Diana', 120),
      legalName: safeStr(state.config.legalName, 160),
      ruc: safeStr(state.config.ruc, 20),
      mainAddress: safeStr(state.config.mainAddress, 200),
      branchAddress: safeStr(state.config.branchAddress, 200),
      establishmentCode: safeStr(state.config.establishmentCode || '001', 10),
      emissionPointCode: safeStr(state.config.emissionPointCode || '001', 10),
      nextSequential: Math.max(1, Number(state.config.nextSequential) || 1),
      sriEnvironment: state.config.sriEnvironment,
      costingMethod: state.config.costingMethod,
      defaultTaxRate:
        typeof state.config.defaultTaxRate === 'number' &&
        Number.isFinite(state.config.defaultTaxRate)
          ? state.config.defaultTaxRate
          : null,
      pinEnabled: Boolean(state.config.pinEnabled),
      pinHash: safeStr(state.config.pinHash, 128),
      darkMode: Boolean(state.config.darkMode),
      updatedAt: safeStr(state.config.updatedAt || new Date().toISOString(), 64),
    };

    if (byteLength <= 900000) {
      storePayload.snapshotJson = serialized;
    } else {
      console.warn(
        `El respaldo supera 900 KB (${byteLength} bytes); se omitió snapshotJson para no sobrescribir datos previos.`,
      );
    }

    ops.push((b) => b.set(storeRef, sanitizeFirestoreMap(storePayload), { merge: true }));

    const nextKnownBySubcol = new Map<string, Set<string>>();

    const addCollection = <T extends { id: string }>(
      subcol: string,
      items: T[],
      mapItem: (item: T) => Record<string, unknown>,
    ) => {
      const nextIds = new Set<string>();
      for (const item of items) {
        const cleanId = sanitizeId(item.id);
        nextIds.add(cleanId);
        const docData = sanitizeFirestoreMap({
          ...mapItem(item),
          id: cleanId,
          ownerId: uid,
        });
        ops.push((b) => b.set(doc(runtime.db, 'stores', uid, subcol, cleanId), docData));
      }

      if (loadedSubcols.has(subcol)) {
        const prevIds = knownMap.get(subcol);
        if (prevIds) {
          for (const staleId of prevIds) {
            if (!nextIds.has(staleId)) {
              ops.push((b) => b.delete(doc(runtime.db, 'stores', uid, subcol, staleId)));
            }
          }
        }
      }
      nextKnownBySubcol.set(subcol, nextIds);
    };

    addCollection('products', state.products, (p) => ({
      name: safeStr(p.name, 140),
      brand: safeStr(p.brand, 100),
      category: safeStr(p.category, 60),
      subCategory: safeStr(p.subCategory, 60),
      sku: safeStr(p.sku, 60),
      isReturnable: Boolean(p.isReturnable),
      containerTypeId: safeStr(p.containerTypeId, 128),
      unitCost: p.unitCost,
      priceTakeaway: p.priceTakeaway,
      priceLocal: p.priceLocal,
      taxRate: p.taxRate,
      stockUnits: p.stockUnits,
      minStockUnits: p.minStockUnits,
      presentations: Array.isArray(p.presentations) ? p.presentations.slice(0, 20) : [],
      active: Boolean(p.active),
      ...(p.mediaId ? { mediaId: safeStr(p.mediaId, 128) } : {}),
      ...(p.imageUrl ? { imageUrl: safeStr(p.imageUrl, 300) } : {}),
    }));

    addCollection('combos', state.combos, (c) => ({
      name: safeStr(c.name, 140),
      priceTakeaway: c.priceTakeaway,
      priceLocal: c.priceLocal,
      taxRate: c.taxRate,
      items: Array.isArray(c.items) ? c.items.slice(0, 50) : [],
      active: Boolean(c.active),
      ...(c.mediaId ? { mediaId: safeStr(c.mediaId, 128) } : {}),
    }));

    addCollection('containers', state.containers, (c) => ({
      name: safeStr(c.name, 100),
      depositValue: c.depositValue,
      emptyInStock: c.emptyInStock,
      loanedToCustomers: c.loanedToCustomers,
      owedToSuppliers: c.owedToSuppliers,
    }));

    addCollection('customers', state.customers, (c) => ({
      name: safeStr(c.name, 140),
      idType: c.idType,
      idNumber: safeStr(c.idNumber, 30),
      phone: safeStr(c.phone, 30),
      email: safeStr(c.email, 120),
      address: safeStr(c.address, 200),
      creditLimit: c.creditLimit,
      balance: c.balance,
      ...(c.lastDueDate ? { lastDueDate: safeStr(c.lastDueDate, 32) } : {}),
    }));

    addCollection('suppliers', state.suppliers, (s) => ({
      name: safeStr(s.name, 140),
      ruc: safeStr(s.ruc, 20),
      phone: safeStr(s.phone, 30),
      email: safeStr(s.email, 120),
      address: safeStr(s.address, 200),
      balance: s.balance,
    }));

    addCollection('sales', state.sales, (s) => ({
      createdAt: safeStr(s.createdAt, 64),
      mode: s.mode,
      tabLabel: safeStr(s.tabLabel, 80),
      customerId: safeStr(s.customerId, 128),
      customerName: safeStr(s.customerName, 140),
      subtotal: s.subtotal,
      discount: s.discount,
      taxTotal: s.taxTotal,
      total: s.total,
      totalCost: s.totalCost,
      cashPaid: s.cashPaid,
      transferPaid: s.transferPaid,
      cardPaid: s.cardPaid,
      fiadoAmount: s.fiadoAmount,
      containerDepositAmount: s.containerDepositAmount,
      status: s.status,
      invoiceStatus: s.invoiceStatus,
      items: Array.isArray(s.items) ? s.items.slice(0, 100) : [],
      invoiceSequential: safeStr(s.invoiceSequential, 40),
      accessKey: safeStr(s.accessKey, 64),
    }));

    addCollection('cashSessions', state.cashSessions, (cs) => ({
      openedAt: safeStr(cs.openedAt, 64),
      openingAmount: cs.openingAmount,
      status: cs.status,
      ...(cs.closedAt ? { closedAt: safeStr(cs.closedAt, 64) } : {}),
      ...(typeof cs.expectedCash === 'number' ? { expectedCash: cs.expectedCash } : {}),
      ...(typeof cs.countedCash === 'number' ? { countedCash: cs.countedCash } : {}),
      ...(typeof cs.difference === 'number' ? { difference: cs.difference } : {}),
      ...(cs.notes ? { notes: safeStr(cs.notes, 240) } : {}),
    }));

    addCollection('cashMovements', state.cashMovements, (cm) => ({
      sessionId: safeStr(cm.sessionId, 128),
      createdAt: safeStr(cm.createdAt, 64),
      direction: cm.direction,
      origin: safeStr(cm.origin, 60),
      method: cm.method,
      amount: cm.amount,
      description: safeStr(cm.description, 200),
      isCustodyDeposit: Boolean(cm.isCustodyDeposit),
      ...(cm.refId ? { refId: safeStr(cm.refId, 128) } : {}),
    }));

    addCollection('purchases', state.purchases, (p) => ({
      supplierId: safeStr(p.supplierId, 128),
      supplierName: safeStr(p.supplierName, 140),
      createdAt: safeStr(p.createdAt, 64),
      dueDate: safeStr(p.dueDate, 32),
      paymentType: p.paymentType,
      total: p.total,
      paidAmount: p.paidAmount,
      items: Array.isArray(p.items) ? p.items.slice(0, 100) : [],
      ...(p.notes ? { notes: safeStr(p.notes, 200) } : {}),
    }));

    addCollection('expenses', state.expenses, (e) => ({
      kind: e.kind,
      category: safeStr(e.category, 80),
      description: safeStr(e.description, 200),
      amount: e.amount,
      method: e.method,
      createdAt: safeStr(e.createdAt, 64),
    }));

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(runtime.db);
      for (const applyOp of ops.slice(i, i + 400)) {
        applyOp(batch);
      }
      await batch.commit();
    }

    for (const [k, v] of nextKnownBySubcol.entries()) {
      knownMap.set(k, v);
      loadedSubcols.add(k);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, storePath);
  }
}

export function subscribeStoreRealtime(
  uid: string,
  onRemoteState: (remote: AppState) => void,
  onError?: (err: Error) => void,
): () => void {
  const storeRef = doc(runtime.db, 'stores', uid);
  return onSnapshot(
    storeRef,
    (snap) => {
      if (!snap.exists()) return;
      if (snap.metadata.hasPendingWrites) return;
      const data = snap.data() as Record<string, unknown>;
      if (typeof data.snapshotJson === 'string' && data.snapshotJson.trim()) {
        try {
          const parsed = JSON.parse(data.snapshotJson) as Partial<AppState>;
          onRemoteState(normalizeState(parsed));
        } catch {
          // ignore malformed remote snapshot
        }
      }
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

export async function loadStoreSnapshotFromServer(uid: string): Promise<RemoteLoadResult> {
  const path = `stores/${uid}`;
  try {
    const snap = await getDocFromServer(doc(runtime.db, 'stores', uid));
    if (!snap.exists()) {
      return { status: 'missing' };
    }
    const data = snap.data() as Record<string, unknown>;
    if (typeof data.snapshotJson === 'string' && data.snapshotJson.trim()) {
      try {
        return {
          status: 'found',
          state: normalizeState(JSON.parse(data.snapshotJson) as Partial<AppState>),
        };
      } catch {
        return { status: 'no_snapshot' };
      }
    }
    return { status: 'no_snapshot' };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadStoreConfigFromFirestore(): Promise<AppState | null> {
  const uid = runtime.auth.currentUser?.uid;
  if (!uid) return null;
  const path = `stores/${uid}`;
  try {
    const snap = await getDoc(doc(runtime.db, 'stores', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (typeof data.snapshotJson === 'string' && data.snapshotJson.trim()) {
      return normalizeState(JSON.parse(data.snapshotJson) as Partial<AppState>);
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveMediaToFirestore(asset: MediaAsset): Promise<void> {
  const uid = runtime.auth.currentUser?.uid;
  if (!uid) return;
  try {
    const ref = doc(runtime.db, 'stores', uid, 'media', sanitizeId(asset.id));
    await setDoc(ref, {
      id: sanitizeId(asset.id),
      ownerId: uid,
      kind: asset.kind,
      mimeType: asset.mimeType,
      dataUrl: asset.dataUrl,
      createdAt: asset.createdAt,
    });
  } catch (err) {
    console.warn('No se pudo respaldar imagen en Firestore:', formatFirebaseErrorDiagnostic(err));
  }
}

export async function loadMediaFromFirestore(mediaId: string): Promise<MediaAsset | null> {
  const uid = runtime.auth.currentUser?.uid;
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(runtime.db, 'stores', uid, 'media', sanitizeId(mediaId)));
    if (!snap.exists()) return null;
    return snap.data() as MediaAsset;
  } catch {
    return null;
  }
}

export async function deleteMediaFromFirestore(mediaId: string): Promise<void> {
  const uid = runtime.auth.currentUser?.uid;
  if (!uid) return;
  try {
    await deleteDoc(doc(runtime.db, 'stores', uid, 'media', sanitizeId(mediaId)));
  } catch {
    // ignore
  }
}
