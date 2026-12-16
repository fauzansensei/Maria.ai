import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SHARED_FIREBASE_DATABASE_URL =
  ((import.meta as any)?.env?.VITE_FIREBASE_DATABASE_URL as string | undefined)?.trim() ||
  (firebaseConfig as { databaseURL?: string }).databaseURL ||
  'https://gen-lang-client-0860887544-default-rtdb.asia-southeast1.firebasedatabase.app';

export const app =
  getApps().length > 0
    ? getApp()
    : initializeApp({
        ...firebaseConfig,
        databaseURL: SHARED_FIREBASE_DATABASE_URL,
      });
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export { onAuthStateChanged };
export type { User };

export async function resolveRedirectSignIn(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      const { syncUserProfile } = await import('./firebase.ts');
      await syncUserProfile(result.user);
      return result.user;
    }
  } catch (err) {
    console.warn('Redirect sign-in resolution notice:', err);
  }
  return null;
}

export async function loginWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user) {
      const { syncUserProfile } = await import('./firebase.ts');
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
