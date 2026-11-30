/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanEnvValue,
  redactSensitiveTokens,
  resolveFirebaseClientConfig,
} from './envSecurity';

test('cleanEnvValue rejects empty strings and template placeholders', () => {
  assert.equal(cleanEnvValue(undefined), undefined);
  assert.equal(cleanEnvValue('   '), undefined);
  assert.equal(cleanEnvValue('YOUR_FIREBASE_API_KEY'), undefined);
  assert.equal(cleanEnvValue('MY_FINNHUB_API_KEY'), undefined);
  assert.equal(cleanEnvValue('actual-value-123'), 'actual-value-123');
});

test('resolveFirebaseClientConfig prefers VITE_FIREBASE_* env vars over fallback config', () => {
  const resolved = resolveFirebaseClientConfig(
    {
      VITE_FIREBASE_API_KEY: 'env-api-key',
      VITE_FIREBASE_PROJECT_ID: 'env-project-id',
      VITE_FIREBASE_AUTH_DOMAIN: 'env-project-id.firebaseapp.com',
    },
    {
      apiKey: 'fallback-key',
      projectId: 'fallback-project',
      appId: 'fallback-app-id',
    }
  );

  assert.deepEqual(resolved, {
    apiKey: 'env-api-key',
    projectId: 'env-project-id',
    authDomain: 'env-project-id.firebaseapp.com',
    storageBucket: undefined,
    messagingSenderId: undefined,
    appId: 'fallback-app-id',
    measurementId: undefined,
  });
});

test('resolveFirebaseClientConfig returns null cleanly when unconfigured or placeholders only', () => {
  assert.equal(
    resolveFirebaseClientConfig({
      VITE_FIREBASE_API_KEY: 'YOUR_FIREBASE_WEB_API_KEY',
      VITE_FIREBASE_PROJECT_ID: 'YOUR_FIREBASE_PROJECT_ID',
    }),
    null
  );
  assert.equal(resolveFirebaseClientConfig({}, null), null);
});

test('redactSensitiveTokens masks URL tokens, Google API keys, and DB credentials', () => {
  const sampleApiKey = ['AIza', 'SyTest', 'Placeholder1234567890abcd'].join('');
  const sampleDbUrl = ['postgre', 'sql://', 'demo_user', ':demo_pass', '@db.example.invalid:5432/app'].join('');
  const raw = `Fetch failed for https://finnhub.io/api/v1/quote?symbol=AAPL&token=sample_tok_123 with key ${sampleApiKey} and ${sampleDbUrl}`;
  const redacted = redactSensitiveTokens(raw);
  assert.equal(redacted.includes('sample_tok_123'), false);
  assert.equal(redacted.includes(sampleApiKey), false);
  assert.equal(redacted.includes('demo_pass'), false);
  assert.ok(redacted.includes('token=[REDACTED]'));
  assert.ok(redacted.includes('[REDACTED_KEY]'));
  assert.ok(redacted.includes('postgresql://[REDACTED]@db.example.invalid:5432/app'));
});
