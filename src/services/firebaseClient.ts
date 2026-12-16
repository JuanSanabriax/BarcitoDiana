import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AppState } from '../types/domain';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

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
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase configuration offline or unreachable.');
    }
    return false;
  }
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'item_1';
}

export async function syncStateToFirestore(state: AppState): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const storePath = `stores/${uid}`;
  try {
    const batch = writeBatch(db);
    const storeRef = doc(db, 'stores', uid);
    batch.set(storeRef, {
      ownerId: uid,
      businessName: state.config.businessName.slice(0, 120),
      legalName: state.config.legalName.slice(0, 160),
      ruc: state.config.ruc.slice(0, 20),
      mainAddress: state.config.mainAddress.slice(0, 200),
      branchAddress: state.config.branchAddress.slice(0, 200),
      establishmentCode: state.config.establishmentCode.slice(0, 10),
      emissionPointCode: state.config.emissionPointCode.slice(0, 10),
      nextSequential: state.config.nextSequential,
      sriEnvironment: state.config.sriEnvironment,
      costingMethod: state.config.costingMethod,
      pinEnabled: state.config.pinEnabled,
      pinCode: state.config.pinCode.slice(0, 12),
      darkMode: state.config.darkMode,
      updatedAt: state.config.updatedAt.slice(0, 64),
    });

    const addCollection = <T extends { id: string }>(
      subcol: string,
      items: T[],
      mapItem: (item: T) => Record<string, unknown>,
    ) => {
      for (const item of items.slice(0, 40)) {
        const cleanId = sanitizeId(item.id);
        batch.set(doc(db, 'stores', uid, subcol, cleanId), {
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

export async function loadStoreConfigFromFirestore(): Promise<Partial<AppState['config']> | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const path = `stores/${uid}`;
  try {
    const q = query(collection(db, 'stores'), limit(1));
    const snap = await getDocs(q);
    const mine = snap.docs.find((d) => d.id === uid);
    return mine ? (mine.data() as Partial<AppState['config']>) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
