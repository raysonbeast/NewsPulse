/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface FirebaseClientConfigInput {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
}

export interface ResolvedFirebaseClientConfig {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
}

const PLACEHOLDER_PREFIXES = ['YOUR_', 'MY_', 'REPLACE_', 'CHANGEME'];

export function cleanEnvValue(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (PLACEHOLDER_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return undefined;
  }
  return trimmed;
}

/**
 * Resolves Firebase Web SDK configuration from Vite environment variables first,
 * with an optional gitignored local config fallback, returning null when unconfigured.
 */
export function resolveFirebaseClientConfig(
  env: Record<string, unknown>,
  fallbackConfig?: FirebaseClientConfigInput | null
): ResolvedFirebaseClientConfig | null {
  const apiKey = cleanEnvValue(env.VITE_FIREBASE_API_KEY) ?? cleanEnvValue(fallbackConfig?.apiKey);
  const projectId =
    cleanEnvValue(env.VITE_FIREBASE_PROJECT_ID) ?? cleanEnvValue(fallbackConfig?.projectId);

  if (!apiKey || !projectId) {
    return null;
  }

  return {
    apiKey,
    projectId,
    authDomain:
      cleanEnvValue(env.VITE_FIREBASE_AUTH_DOMAIN) ?? cleanEnvValue(fallbackConfig?.authDomain),
    storageBucket:
      cleanEnvValue(env.VITE_FIREBASE_STORAGE_BUCKET) ??
      cleanEnvValue(fallbackConfig?.storageBucket),
    messagingSenderId:
      cleanEnvValue(env.VITE_FIREBASE_MESSAGING_SENDER_ID) ??
      cleanEnvValue(fallbackConfig?.messagingSenderId),
    appId: cleanEnvValue(env.VITE_FIREBASE_APP_ID) ?? cleanEnvValue(fallbackConfig?.appId),
    measurementId:
      cleanEnvValue(env.VITE_FIREBASE_MEASUREMENT_ID) ??
      cleanEnvValue(fallbackConfig?.measurementId),
  };
}

/**
 * Redacts query tokens, API keys, and credentials from error or log strings before output.
 */
export function redactSensitiveTokens(message: string): string {
  return message
    .replace(/([?&](?:token|apiKey|api_key|key|secret|password)=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_KEY]')
    .replace(/(postgresql?:\/\/)[^@\s"']+@/gi, '$1[REDACTED]@');
}
