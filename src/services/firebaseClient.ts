import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import defaultFirebaseConfig from '../../firebase-applet-config.json';
import type { AppState } from '../types/domain';
import { loadCustomFirebaseConfig, normalizeState } from './storage';

interface ActiveFirebaseRuntime {
  app: FirebaseApp;
  db: Firestore;
  auth: Auth;
  isCustom: boolean;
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
    : defaultFirebaseConfig;

  const appName = custom ? `barcito-custom-${custom.projectId}` : '[DEFAULT]';
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp(activeConfig, appName === '[DEFAULT]' ? undefined : appName);

  const databaseId = custom
    ? custom.firestoreDatabaseId || '(default)'
    : defaultFirebaseConfig.firestoreDatabaseId;

  const db =
    databaseId && databaseId !== '(default)' ? getFirestore(app, databaseId) : getFirestore(app);
  const auth = getAuth(app);

  return { app, db, auth, isCustom: Boolean(custom) };
}

let runtime: ActiveFirebaseRuntime = createRuntime();
const googleProvider = new GoogleAuthProvider();

export function refreshFirebaseRuntime(): ActiveFirebaseRuntime {
  runtime = createRuntime();
  return runtime;
}

export function isUsingCustomFirebase(): boolean {
  return runtime.isCustom;
}

export function getFirebaseAuth(): Auth {
  return runtime.auth;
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
  const errInfo: FirestoreErrorInfo = {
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

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(runtime.auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(runtime.auth);
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'item_1';
}

export async function syncStateToFirestore(state: AppState): Promise<void> {
  const uid = runtime.auth.currentUser?.uid;
  if (!uid) return;

  const storePath = `stores/${uid}`;
  try {
    const batch = writeBatch(runtime.db);
    const storeRef = doc(runtime.db, 'stores', uid);
    const serialized = JSON.stringify(state);
    const snapshotJson = serialized.length <= 850000 ? serialized : '';

    batch.set(storeRef, {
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
    });

    const addCollection = <T extends { id: string }>(
      subcol: string,
      items: T[],
      mapItem: (item: T) => Record<string, unknown>,
    ) => {
      for (const item of items.slice(0, 35)) {
        const cleanId = sanitizeId(item.id);
        batch.set(doc(runtime.db, 'stores', uid, subcol, cleanId), {
          ...mapItem(item),
          id: cleanId,
          ownerId: uid,
        });
      }
    };

    addCollection('products', state.products, (p) => ({
      name: p.name.slice(0, 140),
      brand: p.brand.slice(0, 100),
      category: p.category,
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
    }));

    addCollection('combos', state.combos, (c) => ({
      name: c.name.slice(0, 140),
      priceTakeaway: c.priceTakeaway,
      priceLocal: c.priceLocal,
      taxRate: c.taxRate,
      items: c.items.slice(0, 20),
      active: c.active,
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

    addCollection('openTabs', state.openTabs, (t) => ({
      label: t.label.slice(0, 80),
      customerId: t.customerId.slice(0, 128),
      openedAt: t.openedAt.slice(0, 64),
      items: t.items.slice(0, 50),
      notes: t.notes.slice(0, 240),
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

    addCollection('containerMovements', state.containerMovements, (cm) => ({
      containerTypeId: cm.containerTypeId.slice(0, 128),
      customerId: cm.customerId.slice(0, 128),
      customerName: cm.customerName.slice(0, 140),
      createdAt: cm.createdAt.slice(0, 64),
      kind: cm.kind,
      quantity: cm.quantity,
      depositAmount: cm.depositAmount,
      settled: cm.settled,
      ...(cm.saleId ? { saleId: cm.saleId.slice(0, 128) } : {}),
      ...(cm.notes ? { notes: cm.notes.slice(0, 200) } : {}),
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

    addCollection('stockMovements', state.stockMovements, (sm) => ({
      productId: sm.productId.slice(0, 128),
      productName: sm.productName.slice(0, 140),
      createdAt: sm.createdAt.slice(0, 64),
      type: sm.type,
      quantityDelta: sm.quantityDelta,
      unitCost: sm.unitCost,
      reason: sm.reason.slice(0, 200),
    }));

    await batch.commit();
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
