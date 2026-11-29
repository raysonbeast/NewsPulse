/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRealQuoteSnapshotsToStocks,
  applyRealForexSnapshots,
  updateCandlesWithTick,
} from './marketSyncEngine';
import { INITIAL_STOCKS, INITIAL_FOREX, Candle } from '../data/marketData';

test('applyRealQuoteSnapshotsToStocks updates matching equities from real snapshots without random drift', () => {
  const { updatedStocks, flashes } = applyRealQuoteSnapshotsToStocks(INITIAL_STOCKS, {
    NVDA: {
      symbol: 'NVDA',
      yahooSymbol: 'NVDA',
      price: 125.53,
      change: -15.97,
      changePct: -10.94,
      open: 143.57,
      high: 143.73,
      low: 124.5,
      previousClose: 141.5,
      volume: '626.3M',
      rawVolume: 626274281,
      week52High: 243.37,
      week52Low: 124.5,
      dataStatus: 'LAST_CLOSE',
      quoteTimestamp: 1795208401,
      fetchedAt: '2026-11-22T10:00:00.000Z',
    },
  });

  const nvda = updatedStocks.find((s) => s.symbol === 'NVDA');
  assert.ok(nvda);
  assert.equal(nvda.price, 125.53);
  assert.equal(nvda.changePct, -10.94);
  assert.equal(nvda.hasRealQuote, true);
  assert.equal(nvda.dataStatus, 'LAST_CLOSE');
  assert.equal(Object.keys(flashes).length, 0);
});

test('applyRealForexSnapshots maps real FX rates accurately without synthetic jitter', () => {
  const updated = applyRealForexSnapshots(INITIAL_FOREX, [
    {
      pair: 'EUR/USD',
      rate: 1.099,
      change: 0.0012,
      changePct: 0.11,
      bid: 1.0989,
      ask: 1.0991,
      high: 1.101,
      low: 1.095,
      dataStatus: 'LAST_CLOSE',
      fetchedAt: '2026-11-22T10:00:00.000Z',
    },
  ]);

  const eurusd = updated.find((f) => f.pair === 'EUR/USD');
  assert.ok(eurusd);
  assert.equal(eurusd.rate, 1.099);
  assert.equal(eurusd.hasRealQuote, true);
  assert.equal(eurusd.dataStatus, 'LAST_CLOSE');
});

test('updateCandlesWithTick updates only the final candle deterministically without fabricating random volume', () => {
  const candles: Candle[] = [
    { time: '09:30', timestamp: 1, open: 100, high: 102, low: 99, close: 101, volume: 5000 },
    { time: '09:31', timestamp: 2, open: 101, high: 103, low: 100, close: 102, volume: 6000 },
  ];

  const updated = updateCandlesWithTick(candles, 105.5);
  assert.equal(updated.length, 2);
  assert.equal(updated[0].close, 101);
  assert.equal(updated[1].close, 105.5);
  assert.equal(updated[1].high, 105.5);
  assert.equal(updated[1].volume, 6000);
});
