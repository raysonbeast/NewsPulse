/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps } from 'firebase-admin/app';
import { Auth, getAuth } from 'firebase-admin/auth';
import { cleanEnvValue } from '../utils/envSecurity.ts';

function resolveServerFirebaseProjectId(): string | undefined {
  return (
    cleanEnvValue(process.env.FIREBASE_PROJECT_ID) ??
    cleanEnvValue(process.env.GOOGLE_CLOUD_PROJECT) ??
    cleanEnvValue(process.env.VITE_FIREBASE_PROJECT_ID)
  );
}

let adminAuthInstance: Auth | null = null;
let initializedAttempted = false;
let hasWarnedMissing = false;

export function getAdminAuth(): Auth | null {
  if (adminAuthInstance) return adminAuthInstance;
  if (initializedAttempted) return null;
  initializedAttempted = true;

  const projectId = resolveServerFirebaseProjectId();
  if (!projectId && getApps().length === 0) {
    if (!hasWarnedMissing) {
      hasWarnedMissing = true;
      console.warn(
        '[NewsPulse] Firebase Admin not configured (set FIREBASE_PROJECT_ID or GOOGLE_CLOUD_PROJECT in .env). Authenticated watchlist routes will return 503; market feeds, charts, and sector routes remain active.'
      );
    }
    return null;
  }

  try {
    if (!getApps().length && projectId) {
      initializeApp({ projectId });
    }
    adminAuthInstance = getAuth();
    return adminAuthInstance;
  } catch (err) {
    console.warn('Firebase Admin initialization skipped:', err);
    adminAuthInstance = null;
    return null;
  }
}
