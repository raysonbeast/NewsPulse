/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonResponseSafely } from './safeFetch';

test('parseJsonResponseSafely parses valid JSON response cleanly', async () => {
  const res = new Response(JSON.stringify({ ok: true, value: 42 }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
  const result = await parseJsonResponseSafely<{ ok: boolean; value: number }>(res);
  assert.equal(result.ok, true);
  assert.equal(result.data?.value, 42);
  assert.equal(result.error, null);
});

test('parseJsonResponseSafely rejects HTML doctype fallback without throwing', async () => {
  const res = new Response('<!doctype html><html><body>SPA</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html' },
  });
  const result = await parseJsonResponseSafely(res);
  assert.equal(result.ok, false);
  assert.equal(result.isHtmlFallback, true);
  assert.equal(result.data, null);
  assert.match(result.error || '', /HTML instead of JSON/);
});

test('parseJsonResponseSafely catches HTML even when content-type header is missing', async () => {
  const res = new Response('<!DOCTYPE html><html></html>', { status: 502 });
  const result = await parseJsonResponseSafely(res);
  assert.equal(result.ok, false);
  assert.equal(result.isHtmlFallback, true);
  assert.equal(result.data, null);
});
