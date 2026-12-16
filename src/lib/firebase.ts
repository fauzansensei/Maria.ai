import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
  updateDoc,
  setLogLevel,
} from 'firebase/firestore';
import { getDatabase, type Database } from 'firebase/database';
import type { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  app,
  auth,
  googleProvider,
  loginWithGoogle,
  logoutUser,
  resolveRedirectSignIn,
  SHARED_FIREBASE_DATABASE_URL,
} from './firebaseAuth.ts';

// Silence verbose internal Firestore offline/retry warnings
try {
  setLogLevel('silent');
} catch {}

// Initialize with in-memory cache and auto-detecting transport
try {
  initializeFirestore(
    app,
    {
      localCache: memoryLocalCache(),
      experimentalAutoDetectLongPolling: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch (_) {
  // If already initialized
}

// CRITICAL: The app will break without this line
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export let rtdb: Database | null = null;
try {
  rtdb = getDatabase(app, SHARED_FIREBASE_DATABASE_URL);
} catch (rtdbInitErr) {
  console.warn('Realtime Database init notice:', rtdbInitErr);
}
export {
  auth,
  googleProvider,
  loginWithGoogle,
  logoutUser,
  resolveRedirectSignIn,
  SHARED_FIREBASE_DATABASE_URL,
};

// Standard Operation Types for security audit error handling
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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): void {
  const errMessage = error instanceof Error ? error.message : String(error);
  const errCode = String((error as any)?.code || '').toLowerCase();
  const isTransientOrOffline =
    errCode === 'unavailable' ||
    errCode === 'cancelled' ||
    errCode === 'aborted' ||
    errCode === 'deadline-exceeded' ||
    errMessage.includes('Could not reach Cloud Firestore') ||
    errMessage.includes('unavailable') ||
    errMessage.includes('client is offline') ||
    errMessage.includes('network');

  const errInfo: FirestoreErrorInfo = {
    error: errMessage,
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified || null,
      isAnonymous: auth.currentUser?.isAnonymous || null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };

  if (isTransientOrOffline) {
    console.warn('Firestore Connection/Offline State Notice: ', JSON.stringify(errInfo));
    return; // Gracefully handle offline or transient connection failures without throwing fatal crashes
  }

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Test connection on demand (never eagerly on anonymous boot)
export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection')).catch(() => {
      // Client operates in offline cache mode until backend is reached
    });
  } catch {
    // Client operates in offline cache mode until backend is reached
  }
}

// Sync user profile safely while respecting Firestore security rules on create vs update
export async function syncUserProfile(user: User): Promise<void> {
  if (!user?.uid) return;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const safeDisplayName = (user.displayName || user.email?.split('@')[0] || 'Pengguna').slice(0, 100);
    const safeEmail = (user.email || `${user.uid}@user.local`).slice(0, 150);
    const safePhotoURL = (user.photoURL || '').slice(0, 500);

    if (snap.exists()) {
      const existingData = snap.data() || {};
      if (
        existingData.displayName === safeDisplayName &&
        (existingData.photoURL || '') === safePhotoURL
      ) {
        return;
      }
      await updateDoc(userRef, {
        displayName: safeDisplayName,
        photoURL: safePhotoURL,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        userId: user.uid,
        displayName: safeDisplayName,
        email: safeEmail,
        photoURL: safePhotoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Failed to sync user profile to Firestore:', err);
  }
}

export interface ConversationItem {
  id: string;
  userId: string;
  title: string;
  model: string;
  mode: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'model' | 'system';
  content: string;
  model?: string;
  imageUri?: string;
  groundingLinks?: Array<{ title?: string; uri: string }>;
  thinkingProcess?: string;
  audioUri?: string;
  createdAt?: any;
}
