
// services/firebase.ts
import { initializeApp, FirebaseOptions } from 'firebase/app';
import {
  getFirestore,
  enableIndexedDbPersistence,
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  writeBatch,
  getDocs,
  runTransaction, 
  setLogLevel,
  query,
  QueryConstraint,
  initializeFirestore,
  CACHE_SIZE_UNLIMITED
} from 'firebase/firestore';

import { FirebaseConfig } from '../types';
import { sanitizeData } from './utils';

let app = null;
let db = null;

/**
 * Initializes Firebase and Firestore using Modular SDK (v9+)
 */
export const initFirebase = (config: FirebaseConfig): boolean => {
  try {
    if (!app) {
      app = initializeApp(config as FirebaseOptions);
      
      // Initialize Firestore
      // Removing experimentalForceLongPolling to allow WebSockets (more efficient for quota/overhead)
      db = initializeFirestore(app, {
        cacheSizeBytes: CACHE_SIZE_UNLIMITED
      });
      
      // Silence internal SDK logs to prevent console spam on Quota Exceeded
      setLogLevel('error');

      // Enable offline persistence
      enableIndexedDbPersistence(db).catch((err) => {
        if (err.code === 'failed-precondition') {
          console.warn('Persistence failed: Multiple tabs open');
        } else if (err.code === 'unimplemented') {
          console.warn('Persistence not supported by browser');
        }
      });
    }

    console.log('Firebase initialized successfully (Modular v9+)');
    return true;
  } catch (error) {
    console.error('Firebase init error:', error);
    return false;
  }
};

export const getDb = () => {
  if (!db) throw new Error('Firestore not initialized. Call initFirebase first.');
  return db;
};

// --- Subscriptions (Real-time) ---
export const subscribeToCollection = (
  collName: string,
  callback: (data: any[]) => void,
  onError?: (error: any) => void,
  constraints: QueryConstraint[] = []
) => {
  const firestore = getDb();
  const collRef = collection(firestore, collName);
  
  // Apply constraints if provided (e.g., time windows) to save quota
  const q = constraints.length > 0 ? query(collRef, ...constraints) : collRef;

  return onSnapshot(
    q,
    { includeMetadataChanges: true }, 
    (snapshot) => {
      const data = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      callback(data);
    },
    (error) => {
      // Handle Quota Errors gracefully
      if (error.code === 'resource-exhausted') {
        console.error(`Quota Exceeded for ${collName}. Listener stopped.`);
      }
      if (onError) onError(error);
    }
  );
};

// --- One-time Fetch ---
export const getCollection = async (collName: string) => {
  const firestore = getDb();
  const snapshot = await getDocs(collection(firestore, collName));
  return snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));
};

// --- Filtered Fetch (New) ---
export const queryCollection = async (collName: string, constraints: QueryConstraint[]) => {
  const firestore = getDb();
  const q = query(collection(firestore, collName), ...constraints);
  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));
};

// --- Single Doc Fetch (New) ---
export const fbGet = async (collName: string, id: string) => {
  const firestore = getDb();
  const docSnap = await getDoc(doc(firestore, collName, id));
  if (docSnap.exists()) {
    return { id: docSnap.id, ...docSnap.data() };
  }
  return null;
};

// --- Operations ---
export const fbAdd = async (collName: string, data: any) => {
  const firestore = getDb();
  const cleanData = sanitizeData(data);

  try {
    if (cleanData.id) {
      await setDoc(doc(firestore, collName, cleanData.id), cleanData);
      return cleanData.id;
    } else {
      const docRef = await addDoc(collection(firestore, collName), cleanData);
      return docRef.id;
    }
  } catch (e) {
    throw e;
  }
};

export const fbUpdate = async (collName: string, id: string, data: any) => {
  const firestore = getDb();
  const cleanData = sanitizeData(data);
  // CRITICAL FIX: Use updateDoc instead of setDoc(..., {merge:true})
  await updateDoc(doc(firestore, collName, id), cleanData);
};

export const fbDelete = async (collName: string, id: string) => {
  const firestore = getDb();
  await deleteDoc(doc(firestore, collName, id));
};

export const fbWriteBatch = async (collName: string, items: any[], idField: string = 'id') => {
  const firestore = getDb();
  // REDUCED BATCH SIZE: 100 items per batch to be safer with limits
  const BATCH_SIZE = 100;

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = writeBatch(firestore);
    const chunk = items.slice(i, i + BATCH_SIZE);

    for (const item of chunk) {
      const cleanData = sanitizeData(item);
      let docRef;
      if (item[idField]) {
        docRef = doc(firestore, collName, item[idField]);
      } else {
        docRef = doc(collection(firestore, collName)); // auto-id
      }
      batch.set(docRef, cleanData, { merge: true });
    }

    try {
        await batch.commit();
        // INCREASED DELAY: 1000ms delay between batches
        await new Promise(resolve => setTimeout(resolve, 1000));
    } catch (e) {
        console.error("Batch commit failed", e);
        throw e;
    }
  }
};

export const fbDeleteCollection = async (collName: string) => {
  const firestore = getDb();
  const snapshot = await getDocs(collection(firestore, collName));
  const docs = snapshot.docs;
  const BATCH_SIZE = 100;

  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = writeBatch(firestore);
    const chunk = docs.slice(i, i + BATCH_SIZE);

    for (const docSnap of chunk) {
      batch.delete(docSnap.ref);
    }

    await batch.commit();
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
};

// Atomic Status Update to prevent race conditions in automation
export const fbAtomicUpdateStatus = async (collName: string, id: string, expectedStatus: string, newStatus: string, extraData: any = {}): Promise<boolean> => {
    const firestore = getDb();
    const docRef = doc(firestore, collName, id);
    try {
        return await runTransaction(firestore, async (transaction) => {
            const docSnap = await transaction.get(docRef);
            if (!docSnap.exists()) return false;
            
            const data = docSnap.data();
            if (data.status === expectedStatus) {
                transaction.update(docRef, { 
                    status: newStatus, 
                    ...sanitizeData(extraData) 
                });
                return true;
            }
            return false;
        });
    } catch (e) {
        console.error("Transaction failed", e);
        return false;
    }
};
