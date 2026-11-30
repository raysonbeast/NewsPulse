/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, getApps } from 'firebase-admin/app';
import { Auth, getAuth } from 'firebase-admin/auth';
import { cleanEnvValue } from '../utils/envSecurity.ts';

function resolveServerFirebaseProjectId(): string | undefined {
  const fromEnv =
    cleanEnvValue(process.env.FIREBASE_PROJECT_ID) ??
    cleanEnvValue(process.env.GOOGLE_CLOUD_PROJECT) ??
    cleanEnvValue(process.env.VITE_FIREBASE_PROJECT_ID);

  if (fromEnv) return fromEnv;

  try {
    const localConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(localConfigPath)) {
      const raw = fs.readFileSync(localConfigPath, 'utf8');
      const parsed = JSON.parse(raw) as { projectId?: unknown };
      return cleanEnvValue(parsed.projectId);
    }
  } catch {
    // Ignore unreadable or malformed optional local config
  }

  return undefined;
}

let adminAuthInstance: Auth | null = null;
const projectId = resolveServerFirebaseProjectId();

if (projectId || getApps().length > 0) {
  try {
    if (!getApps().length && projectId) {
      initializeApp({ projectId });
    }
    adminAuthInstance = getAuth();
  } catch (err) {
    console.warn('Firebase Admin initialization skipped:', err);
    adminAuthInstance = null;
  }
}

export const adminAuth: Auth | null = adminAuthInstance;
