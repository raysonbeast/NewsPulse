/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider, isFirebaseClientConfigured } from '../lib/firebase';
import { safeFetchJson } from '../utils/safeFetch';

interface AuthContextValue {
  user: User | null;
  idToken: string | null;
  loading: boolean;
  authError: string | null;
  authConfigured: boolean;
  watchlist: string[];
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  toggleWatchlistSymbol: (symbol: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseClientConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [watchlist, setWatchlist] = useState<string[]>([]);

  const syncUserSession = useCallback(async (firebaseUser: User) => {
    try {
      const token = await firebaseUser.getIdToken();
      setIdToken(token);
      const res = await safeFetchJson<{ ok: boolean; watchlist?: string[] }>('/api/user/session', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok && res.data?.ok && Array.isArray(res.data.watchlist)) {
        setWatchlist(res.data.watchlist);
      }
    } catch {
      // Keep auth state valid even if optional watchlist sync fails
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        await syncUserSession(nextUser);
      } else {
        setIdToken(null);
        setWatchlist([]);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [syncUserSession]);

  const signInWithGoogle = useCallback(async () => {
    if (!auth || !googleAuthProvider) {
      setAuthError('Firebase Sign-In is not configured in environment variables.');
      return;
    }
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      await syncUserSession(cred.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed');
    }
  }, [syncUserSession]);

  const logout = useCallback(async () => {
    if (!auth) return;
    setAuthError(null);
    try {
      await signOut(auth);
      setIdToken(null);
      setWatchlist([]);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign out failed');
    }
  }, []);

  const toggleWatchlistSymbol = useCallback(
    async (symbol: string) => {
      if (!user) return;
      const token = await user.getIdToken();
      const exists = watchlist.includes(symbol);
      const res = await safeFetchJson<{ ok: boolean; watchlist?: string[] }>(
        exists
          ? `/api/user/watchlist/${encodeURIComponent(symbol)}`
          : '/api/user/watchlist',
        {
          method: exists ? 'DELETE' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: exists ? undefined : JSON.stringify({ symbol }),
        }
      );
      if (res.ok && res.data?.ok && Array.isArray(res.data.watchlist)) {
        setWatchlist(res.data.watchlist);
      }
    },
    [user, watchlist]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        idToken,
        loading,
        authError,
        authConfigured: isFirebaseClientConfigured,
        watchlist,
        signInWithGoogle,
        logout,
        toggleWatchlistSymbol,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
