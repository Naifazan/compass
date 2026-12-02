import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  googleTasksProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  authReady: boolean;
  authError: string | null;
  authErrorCode: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  getGoogleAccessToken: (interactive?: boolean) => Promise<string | null>;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const SESSION_TOKEN_KEY = 'gc_google_access_token';
const SESSION_TOKEN_EXP_KEY = 'gc_google_access_token_exp';

// In-memory + short-lived sessionStorage cache for Google OAuth 2.0 Access Token
let cachedGoogleAccessToken: string | null = null;

function saveSessionAccessToken(token: string): void {
  cachedGoogleAccessToken = token;
  try {
    sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    sessionStorage.setItem(SESSION_TOKEN_EXP_KEY, String(Date.now() + 50 * 60 * 1000));
  } catch {
    // Ignore storage unavailability
  }
}

function readSessionAccessToken(): string | null {
  if (cachedGoogleAccessToken) return cachedGoogleAccessToken;
  try {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY);
    const exp = Number(sessionStorage.getItem(SESSION_TOKEN_EXP_KEY) || 0);
    if (token && exp > Date.now()) {
      cachedGoogleAccessToken = token;
      return token;
    }
  } catch {
    // Ignore storage unavailability
  }
  return null;
}

function clearSessionAccessToken(): void {
  cachedGoogleAccessToken = null;
  try {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_EXP_KEY);
  } catch {
    // Ignore storage unavailability
  }
}

function getFirebaseAuthErrorCode(err: unknown): string {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code?: unknown }).code || '')
    : '';
}

function formatFirebaseAuthError(err: unknown): string {
  const code = getFirebaseAuthErrorCode(err);
  const rawMessage = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing login. Please try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open. Please complete or close it and try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return `Sign-in failed: domain "${window.location.hostname}" is not authorized in Firebase Authentication settings.`;
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled for this Firebase project.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Google Sign-In. Please check your connection and try again.';
    case 'auth/internal-error':
      return 'Authentication service encountered an internal error. Please refresh and try again.';
    default:
      return rawMessage || 'Failed to sign in with Google. Please try again.';
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function syncUserProfileDocs(firebaseUser: User): Promise<void> {
  const userPath = `users/${firebaseUser.uid}`;
  const privatePath = `users/${firebaseUser.uid}/private/info`;
  const displayName = (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'NGO Member').slice(0, 120);

  try {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: firebaseUser.uid,
        displayName,
        role: 'Grant Manager',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  try {
    const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
    const privateSnap = await getDoc(privateRef);
    const payload: Record<string, unknown> = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || 'user@ngo.org',
      updatedAt: serverTimestamp(),
    };
    if (firebaseUser.photoURL) {
      payload.photoURL = firebaseUser.photoURL.slice(0, 500);
    }

    if (!privateSnap.exists()) {
      await setDoc(privateRef, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        email: firebaseUser.email || 'user@ngo.org',
        updatedAt: serverTimestamp(),
      };
      if (firebaseUser.photoURL) {
        updatePayload.photoURL = firebaseUser.photoURL.slice(0, 500);
      }
      await updateDoc(privateRef, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privatePath);
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthErrorCode(null);
  }, []);

  const reportAuthError = useCallback((err: unknown) => {
    setAuthError(formatFirebaseAuthError(err));
    setAuthErrorCode(getFirebaseAuthErrorCode(err));
  }, []);

  useEffect(() => {
    getRedirectResult(auth)
      .then((result) => {
        if (result) {
          const credential = GoogleAuthProvider.credentialFromResult(result);
          if (credential?.accessToken) {
            saveSessionAccessToken(credential.accessToken);
          }
        }
      })
      .catch((err) => {
        console.error('Redirect sign-in error:', err);
        reportAuthError(err);
      });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setLoading(false);

      if (nextUser) {
        setAuthError(null);
        setAuthErrorCode(null);
        testFirestoreConnection().catch(() => {});
        syncUserProfileDocs(nextUser).catch((e) => {
          console.error('Non-fatal user profile Firestore sync notice:', e);
        });
      } else {
        clearSessionAccessToken();
      }
    });

    return () => unsub();
  }, [reportAuthError]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthErrorCode(null);
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        saveSessionAccessToken(credential.accessToken);
      }
    } catch (err) {
      const code = getFirebaseAuthErrorCode(err);
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          reportAuthError(redirectErr);
          console.error('Google Sign-In redirect fallback failed:', redirectErr);
          return;
        }
      }
      reportAuthError(err);
      console.error('Google Sign-In error:', err);
    } finally {
      setLoading(false);
    }
  }, [reportAuthError]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setAuthErrorCode(null);
    await signOut(auth);
    clearSessionAccessToken();
  }, []);

  const getIdToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    try {
      return await current.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }, []);

  const getGoogleAccessToken = useCallback(
    async (interactive = false): Promise<string | null> => {
      const existing = readSessionAccessToken();
      if (existing) {
        return existing;
      }
      if (!interactive) {
        return null;
      }
      try {
        const result = await signInWithPopup(auth, googleTasksProvider);
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          saveSessionAccessToken(credential.accessToken);
          return credential.accessToken;
        }
      } catch (err) {
        console.error('Non-fatal Google Access Token request error:', err);
      }
      return null;
    },
    []
  );

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
      const token = await getIdToken();
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, {
        ...init,
        headers,
      });
    },
    [getIdToken]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authReady,
        authError,
        authErrorCode,
        clearAuthError,
        signInWithGoogle,
        signOutUser,
        getIdToken,
        getGoogleAccessToken,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
