import React, { createContext, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  error: string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: false,
  signIn: async () => {},
  signOut: async () => {},
  error: null,
  clearError: () => {},
});

let firebaseAuthPromise: Promise<typeof import('../lib/firebaseAuth.ts')> | null = null;
const loadFirebaseAuth = () => {
  if (!firebaseAuthPromise) {
    firebaseAuthPromise = import('../lib/firebaseAuth.ts');
  }
  return firebaseAuthPromise;
};

function formatAuthErrorMessage(err: any): string {
  const code = String(err?.code || '');
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Login Google dibatalkan. Silakan coba lagi.';
    case 'auth/popup-blocked':
      return 'Popup login diblokir browser. Izinkan popup atau lanjutkan lewat redirect.';
    case 'auth/network-request-failed':
      return 'Koneksi internet terganggu saat masuk. Periksa jaringan Anda.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return host
        ? `Domain "${host}" belum terdaftar di Firebase Authorized Domains.`
        : 'Domain website ini belum terdaftar di Firebase Authorized Domains.';
    }
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan masuk. Tunggu beberapa saat lalu coba lagi.';
    default:
      return err?.message || 'Gagal masuk dengan Google.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    let unsubscribe = () => {};
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let rafId: number | null = null;

    const initAuth = async () => {
      try {
        const fbAuth = await loadFirebaseAuth();
        if (!mounted) return;

        fbAuth.resolveRedirectSignIn().catch(() => {});

        unsubscribe = fbAuth.onAuthStateChanged(
          fbAuth.auth,
          (currentUser) => {
            if (!mounted) return;
            setUser(currentUser);
            setLoading(false);
            if (currentUser) {
              import('../lib/firebase.ts')
                .then((fb) => fb.syncUserProfile(currentUser))
                .catch(() => {});
            }
          },
          (err) => {
            console.error('Auth state change error:', err);
            if (!mounted) return;
            setError(formatAuthErrorMessage(err));
            setLoading(false);
          }
        );
      } catch (err) {
        console.warn('Deferred auth initialization notice:', err);
      }
    };

    // Defer Firebase Auth initialization until after first paint to protect mobile FCP/LCP
    rafId = requestAnimationFrame(() => {
      timerId = setTimeout(initAuth, 120);
    });

    return () => {
      mounted = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
      unsubscribe();
    };
  }, []);

  const signIn = async () => {
    try {
      setError(null);
      const { loginWithGoogle } = await loadFirebaseAuth();
      await loginWithGoogle();
    } catch (err: any) {
      const code = String(err?.code || '');
      if (
        code === 'auth/unauthorized-domain' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/network-request-failed'
      ) {
        console.warn('Sign in notice:', code);
      } else {
        console.error('Sign in error:', err);
      }
      setError(formatAuthErrorMessage(err));
    }
  };

  const signOut = async () => {
    try {
      setError(null);
      const { logoutUser } = await loadFirebaseAuth();
      await logoutUser();
    } catch (err: any) {
      console.error('Sign out error:', err);
      setError(err?.message || 'Gagal keluar.');
    }
  };

  const clearError = () => setError(null);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut, error, clearError }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
