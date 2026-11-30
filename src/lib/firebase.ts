/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import { Auth, getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  FirebaseClientConfigInput,
  resolveFirebaseClientConfig,
} from '../utils/envSecurity';

const localConfigModules = import.meta.glob<{ default: FirebaseClientConfigInput }>(
  '/firebase-applet-config.json',
  { eager: true }
);
const localFallbackConfig = localConfigModules['/firebase-applet-config.json']?.default ?? null;

const resolvedConfig = resolveFirebaseClientConfig(
  import.meta.env as unknown as Record<string, unknown>,
  localFallbackConfig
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
}

export const isFirebaseClientConfigured = Boolean(authInstance);
export const auth: Auth | null = authInstance;
export const googleAuthProvider = authInstance ? new GoogleAuthProvider() : null;
