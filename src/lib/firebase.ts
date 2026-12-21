/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import { Auth, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { resolveFirebaseClientConfig } from '../utils/envSecurity';

const resolvedConfig = resolveFirebaseClientConfig(
  import.meta.env as unknown as Record<string, unknown>
);

let authInstance: Auth | null = null;
if (resolvedConfig) {
  try {
    const app = getApps().length ? getApp() : initializeApp(resolvedConfig);
    authInstance = getAuth(app);
  } catch (err) {
    console.warn('Firebase client initialization skipped:', err);
    authInstance = null;
  }
} else {
  console.warn(
    '[NewsPulse] Firebase client config missing (set VITE_FIREBASE_API_KEY and VITE_FIREBASE_PROJECT_ID in .env). Sign-In and saved watchlists are disabled; RSS feeds, charts, and sector matrix remain active.'
  );
}

export const isFirebaseClientConfigured = Boolean(authInstance);
export const auth: Auth | null = authInstance;
export const googleAuthProvider = authInstance ? new GoogleAuthProvider() : null;
