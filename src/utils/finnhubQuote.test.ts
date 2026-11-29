/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FINNHUB_POLL_INTERVAL_MS,
  validateSymbol,
  mapToFinnhubSymbol,
  buildFinnhubQuoteUrl,
  isValidFinnhubQuote,
  buildGeminiFinnhubPrompt,
  FinnhubQuote,
} from './finnhubQuote';

test('FINNHUB_POLL_INTERVAL_MS is strictly 30 seconds', () => {
  assert.equal(FINNHUB_POLL_INTERVAL_MS, 30_000);
});

test('validateSymbol normalizes valid symbols and rejects injection strings', () => {
  assert.equal(validateSymbol(' nvda '), 'NVDA');
  assert.equal(validateSymbol('BINANCE:BTCUSDT'), 'BINANCE:BTCUSDT');
  assert.equal(validateSymbol('btc/usd'), 'BTC/USD');
  assert.equal(validateSymbol('EUR/USD'), 'EUR/USD');
  assert.throws(() => validateSymbol('NVDA&token=steal'), /Invalid ticker symbol/);
  assert.throws(() => validateSymbol('../etc/passwd'), /Invalid ticker symbol/);
});

test('mapToFinnhubSymbol maps global terminal symbols accurately', () => {
  assert.equal(mapToFinnhubSymbol('NVDA'), 'NVDA');
  assert.equal(mapToFinnhubSymbol('6758'), '6758.T');
  assert.equal(mapToFinnhubSymbol('BTC/USD'), 'BINANCE:BTCUSDT');
});

test('buildFinnhubQuoteUrl constructs Finnhub /api/v1/quote URL properly', () => {
  const url = buildFinnhubQuoteUrl('AAPL', 'test_token_123');
  assert.equal(url, 'https://finnhub.io/api/v1/quote?symbol=AAPL&token=test_token_123');
});

test('isValidFinnhubQuote validates Finnhub schema and rejects empty zeroed payloads', () => {
  const validQuote: FinnhubQuote = {
    c: 138.9,
    d: 3.1,
    dp: 2.28,
    h: 139.5,
    l: 135.2,
    o: 136.0,
    pc: 135.8,
    t: 1732233600,
  };
  assert.equal(isValidFinnhubQuote(validQuote), true);
  assert.equal(isValidFinnhubQuote({ c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 }), false);
  assert.equal(isValidFinnhubQuote(null), false);
});

test('buildGeminiFinnhubPrompt embeds the exact returned Finnhub JSON into the prompt', () => {
  const sampleQuote: FinnhubQuote = {
    c: 234.15,
    d: 1.75,
    dp: 0.75,
    h: 235.0,
    l: 231.9,
    o: 232.5,
    pc: 232.4,
    t: 1732233600,
  };
  const prompt = buildGeminiFinnhubPrompt('AAPL', sampleQuote);
  const expectedEmbeddedJson = JSON.stringify(sampleQuote, null, 2);

  assert.ok(prompt.includes('AAPL'), 'Prompt should mention target symbol');
  assert.ok(prompt.includes(expectedEmbeddedJson), 'Prompt must embed the exact Finnhub JSON payload');
});
