/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeminiCooldownTracker, parseGeminiError } from './geminiError';

test('parseGeminiError classifies HTTP 402 prepayment credits depleted wrapped in JSON', () => {
  const err = new Error(
    JSON.stringify({
      error: {
        code: 402,
        message:
          'Your prepayment credits are depleted. Please go to AI Studio to manage your project and billing.',
        status: 'RESOURCE_EXHAUSTED',
      },
    })
  );

  const parsed = parseGeminiError(err);
  assert.equal(parsed.code, 402);
  assert.equal(parsed.status, 'RESOURCE_EXHAUSTED');
  assert.equal(parsed.isCreditDepleted, true);
  assert.equal(parsed.isQuotaOrRateLimited, true);
  assert.equal(parsed.isFallbackEligible, true);
  assert.match(parsed.friendlyMessage, /prepayment credits depleted/i);
});

test('parseGeminiError handles prefixed GoogleGenAI JSON error messages and 503 transient errors', () => {
  const transient = new Error('Got status: 503 UNAVAILABLE {"error":{"code":503,"status":"UNAVAILABLE","message":"Model overloaded"}}');
  const parsed = parseGeminiError(transient);

  assert.equal(parsed.code, 503);
  assert.equal(parsed.isCreditDepleted, false);
  assert.equal(parsed.isTransient, true);
  assert.equal(parsed.isFallbackEligible, true);
  assert.match(parsed.friendlyMessage, /temporarily unavailable/i);
});

test('parseGeminiError does not mark 400 invalid argument errors as quota/credit fallback', () => {
  const badReq = new Error('{"error":{"code":400,"message":"Invalid schema field","status":"INVALID_ARGUMENT"}}');
  const parsed = parseGeminiError(badReq);

  assert.equal(parsed.code, 400);
  assert.equal(parsed.isCreditDepleted, false);
  assert.equal(parsed.isQuotaOrRateLimited, false);
  assert.equal(parsed.isTransient, false);
  assert.equal(parsed.isFallbackEligible, false);
  assert.equal(parsed.friendlyMessage, 'Invalid schema field');
});

test('createGeminiCooldownTracker activates cooldown on 402, suppresses repeat log flags, and resets after expiry or success', () => {
  const tracker = createGeminiCooldownTracker();
  const baseMs = 1_700_000_000_000;

  assert.equal(tracker.shouldSkipGemini(baseMs).skip, false);

  const err402 = new Error(
    '{"error":{"code":402,"message":"Your prepayment credits are depleted.","status":"RESOURCE_EXHAUSTED"}}'
  );

  const first = tracker.recordGeminiFailure(err402, baseMs);
  assert.equal(first.enteredCooldown, true);
  assert.equal(first.shouldLogOnce, true);

  const second = tracker.recordGeminiFailure(err402, baseMs + 5_000);
  assert.equal(second.enteredCooldown, true);
  assert.equal(second.shouldLogOnce, false);

  const skipState = tracker.shouldSkipGemini(baseMs + 60_000);
  assert.equal(skipState.skip, true);
  assert.equal(skipState.quotaExceeded, true);
  assert.ok(skipState.remainingMs > 0);
  assert.match(skipState.notice || '', /prepayment credits depleted/i);

  // After 10-minute cooldown window expires from the latest failure timestamp
  assert.equal(tracker.shouldSkipGemini(baseMs + 5_000 + 10 * 60 * 1000 + 1).skip, false);

  // Re-entering and then recording success clears immediately
  tracker.recordGeminiFailure(err402, baseMs + 20_000_000);
  assert.equal(tracker.shouldSkipGemini(baseMs + 20_001_000).skip, true);
  tracker.recordGeminiSuccess();
  assert.equal(tracker.shouldSkipGemini(baseMs + 20_001_000).skip, false);
  assert.equal(tracker.getNotice(baseMs + 20_001_000), null);
});
