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
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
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

export function refreshFirebaseRuntime(): ActiveFirebaseRuntime {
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

  // Extract nested JSON FirestoreErrorInfo if wrapped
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
  await signOut(runtime.auth);
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'item_1';
}

const knownSubcolIds = new Map<string, Map<string, Set<string>>>();

async function ensureKnownSubcolIds(uid: string, subcols: string[]): Promise<Map<string, Set<string>>> {
  let bySubcol = knownSubcolIds.get(uid);
  if (bySubcol) return bySubcol;
  bySubcol = new Map();
  await Promise.all(
    subcols.map(async (subcol) => {
      try {
        const snap = await getDocs(collection(runtime.db, 'stores', uid, subcol));
        bySubcol!.set(
          subcol,
          new Set(snap.docs.map((d) => d.id)),
        );
      } catch {
        bySubcol!.set(subcol, new Set());
      }
    }),
  );
  knownSubcolIds.set(uid, bySubcol);
  return bySubcol;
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
    const knownMap = await ensureKnownSubcolIds(uid, subcolNames);
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    const storeRef = doc(runtime.db, 'stores', uid);
    const serialized = JSON.stringify(state);
    const snapshotJson = serialized.length <= 880000 ? serialized : '';

    ops.push((b) =>
      b.set(storeRef, {
        ownerId: uid,
        businessName: (state.config.businessName || 'Barcito de Diana').slice(0, 120),
        legalName: (state.config.legalName || '').slice(0, 160),
        ruc: (state.config.ruc || '').slice(0, 20),
        mainAddress: (state.config.mainAddress || '').slice(0, 200),
        branchAddress: (state.config.branchAddress || '').slice(0, 200),
        establishmentCode: (state.config.establishmentCode || '001').slice(0, 10),
        emissionPointCode: (state.config.emissionPointCode || '001').slice(0, 10),
        nextSequential: Math.max(1, state.config.nextSequential || 1),
        sriEnvironment: state.config.sriEnvironment,
        costingMethod: state.config.costingMethod,
        defaultTaxRate:
          typeof state.config.defaultTaxRate === 'number' ? state.config.defaultTaxRate : null,
        pinEnabled: Boolean(state.config.pinEnabled),
        pinHash: (state.config.pinHash || '').slice(0, 128),
        darkMode: Boolean(state.config.darkMode),
        updatedAt: (state.config.updatedAt || new Date().toISOString()).slice(0, 64),
        snapshotJson,
      }),
    );

    const nextKnownBySubcol = new Map<string, Set<string>>();

    const addCollection = <T extends { id: string }>(
      subcol: string,
      items: T[],
      mapItem: (item: T) => Record<string, unknown>,
    ) => {
      const sliced = items.slice(0, 35);
      const nextIds = new Set<string>();
      for (const item of sliced) {
        const cleanId = sanitizeId(item.id);
        nextIds.add(cleanId);
        ops.push((b) =>
          b.set(doc(runtime.db, 'stores', uid, subcol, cleanId), {
            ...mapItem(item),
            id: cleanId,
            ownerId: uid,
          }),
        );
      }

      const prevIds = knownMap.get(subcol);
      if (prevIds) {
        for (const staleId of prevIds) {
          if (!nextIds.has(staleId)) {
            ops.push((b) => b.delete(doc(runtime.db, 'stores', uid, subcol, staleId)));
          }
        }
      }
      nextKnownBySubcol.set(subcol, nextIds);
    };

    addCollection('products', state.products, (p) => ({
      name: p.name.slice(0, 140),
      brand: p.brand.slice(0, 100),
      category: String(p.category).slice(0, 60),
      subCategory: p.subCategory.slice(0, 60),
      sku: p.sku.slice(0, 60),
      isReturnable: p.isReturnable,
      containerTypeId: p.containerTypeId.slice(0, 128),
      unitCost: p.unitCost,
      priceTakeaway: p.priceTakeaway,
      priceLocal: p.priceLocal,
      taxRate: p.taxRate,
      stockUnits: p.stockUnits,
      minStockUnits: p.minStockUnits,
      presentations: p.presentations.slice(0, 10),
      active: p.active,
      ...(p.mediaId ? { mediaId: p.mediaId.slice(0, 128) } : {}),
      ...(p.imageUrl ? { imageUrl: p.imageUrl.slice(0, 300) } : {}),
    }));

    addCollection('combos', state.combos, (c) => ({
      name: c.name.slice(0, 140),
      priceTakeaway: c.priceTakeaway,
      priceLocal: c.priceLocal,
      taxRate: c.taxRate,
      items: c.items.slice(0, 20),
      active: c.active,
      ...(c.mediaId ? { mediaId: c.mediaId.slice(0, 128) } : {}),
    }));

    addCollection('containers', state.containers, (c) => ({
      name: c.name.slice(0, 100),
      depositValue: c.depositValue,
      emptyInStock: c.emptyInStock,
      loanedToCustomers: c.loanedToCustomers,
      owedToSuppliers: c.owedToSuppliers,
    }));

    addCollection('customers', state.customers, (c) => ({
      name: c.name.slice(0, 140),
      idType: c.idType,
      idNumber: c.idNumber.slice(0, 30),
      phone: c.phone.slice(0, 30),
      email: c.email.slice(0, 120),
      address: c.address.slice(0, 200),
      creditLimit: c.creditLimit,
      balance: c.balance,
      ...(c.lastDueDate ? { lastDueDate: c.lastDueDate.slice(0, 32) } : {}),
    }));

    addCollection('suppliers', state.suppliers, (s) => ({
      name: s.name.slice(0, 140),
      ruc: s.ruc.slice(0, 20),
      phone: s.phone.slice(0, 30),
      email: (s.email || '').slice(0, 120),
      address: (s.address || '').slice(0, 200),
      balance: s.balance,
    }));

    addCollection('sales', state.sales, (s) => ({
      createdAt: s.createdAt.slice(0, 64),
      mode: s.mode,
      tabLabel: s.tabLabel.slice(0, 80),
      customerId: s.customerId.slice(0, 128),
      customerName: s.customerName.slice(0, 140),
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
      items: s.items.slice(0, 50),
      invoiceSequential: s.invoiceSequential.slice(0, 40),
      accessKey: s.accessKey.slice(0, 64),
    }));

    addCollection('cashSessions', state.cashSessions, (cs) => ({
      openedAt: cs.openedAt.slice(0, 64),
      openingAmount: cs.openingAmount,
      status: cs.status,
      ...(cs.closedAt ? { closedAt: cs.closedAt.slice(0, 64) } : {}),
      ...(typeof cs.expectedCash === 'number' ? { expectedCash: cs.expectedCash } : {}),
      ...(typeof cs.countedCash === 'number' ? { countedCash: cs.countedCash } : {}),
      ...(typeof cs.difference === 'number' ? { difference: cs.difference } : {}),
      ...(cs.notes ? { notes: cs.notes.slice(0, 240) } : {}),
    }));

    addCollection('cashMovements', state.cashMovements, (cm) => ({
      sessionId: cm.sessionId.slice(0, 128),
      createdAt: cm.createdAt.slice(0, 64),
      direction: cm.direction,
      origin: cm.origin.slice(0, 60),
      method: cm.method,
      amount: cm.amount,
      description: cm.description.slice(0, 200),
      isCustodyDeposit: cm.isCustodyDeposit,
      ...(cm.refId ? { refId: cm.refId.slice(0, 128) } : {}),
    }));

    addCollection('purchases', state.purchases, (p) => ({
      supplierId: p.supplierId.slice(0, 128),
      supplierName: p.supplierName.slice(0, 140),
      createdAt: p.createdAt.slice(0, 64),
      dueDate: p.dueDate.slice(0, 32),
      paymentType: p.paymentType,
      total: p.total,
      paidAmount: p.paidAmount,
      items: p.items.slice(0, 50),
      ...(p.notes ? { notes: p.notes.slice(0, 200) } : {}),
    }));

    addCollection('expenses', state.expenses, (e) => ({
      kind: e.kind,
      category: e.category.slice(0, 80),
      description: e.description.slice(0, 200),
      amount: e.amount,
      method: e.method,
      createdAt: e.createdAt.slice(0, 64),
    }));

    for (let i = 0; i < ops.length; i += 450) {
      const batch = writeBatch(runtime.db);
      for (const applyOp of ops.slice(i, i + 450)) {
        applyOp(batch);
      }
      await batch.commit();
    }

    for (const [k, v] of nextKnownBySubcol.entries()) {
      knownMap.set(k, v);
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

export async function loadStoreConfigFromFirestore(): Promise<AppState | null> {
  const uid = runtime.auth.currentUser?.uid;
  if (!uid) return null;
  const path = `stores/${uid}`;
  try {
    const q = query(collection(runtime.db, 'stores'), limit(1));
    const snap = await getDocs(q);
    const mine = snap.docs.find((d) => d.id === uid);
    if (!mine) return null;
    const data = mine.data() as Record<string, unknown>;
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
    // Non-fatal: local IndexedDB retains media even if Firestore rules reject media subcollection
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
