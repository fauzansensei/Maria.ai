import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  User,
} from 'firebase/auth';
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
import firebaseConfig from '../../firebase-applet-config.json';

// Silence verbose internal Firestore offline/retry warnings
try {
  setLogLevel('silent');
} catch {}

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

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
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

// Test connection on app boot
export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection')).catch(() => {
      // Client operates in offline cache mode until backend is reached
    });
  } catch {
    // Client operates in offline cache mode until backend is reached
  }
}
testConnection();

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

export async function resolveRedirectSignIn(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      await syncUserProfile(result.user);
      return result.user;
    }
  } catch (err) {
    console.warn('Redirect sign-in resolution notice:', err);
  }
  return null;
}

// Auth Helpers (popup with automatic redirect fallback for mobile/WebView browsers)
export async function loginWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user) {
      await syncUserProfile(result.user);
    }
    return result.user;
  } catch (error: any) {
    const code = String(error?.code || '');
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    if (
      code === 'auth/unauthorized-domain' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/network-request-failed'
    ) {
      console.warn('Google sign-in notice:', code);
    } else {
      console.error('Error signing in with Google:', error);
    }
    throw error;
  }
}

export async function logoutUser(): Promise<void> {
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Error signing out:', error);
    throw error;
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
