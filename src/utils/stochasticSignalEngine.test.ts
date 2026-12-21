/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStochasticSignalForSymbol,
  filterTrailing14Days,
  FOURTEEN_DAYS_MS,
  signalStrengthRank,
  sortSectorStocks,
  HistoricalNewsSignalInput,
  HistoricalPricePoint,
} from './stochasticSignalEngine';
import { StockTicker } from '../data/marketData';

const NOW_MS = Date.parse('2026-12-20T18:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

test('filterTrailing14Days strictly excludes records older than 14 days', () => {
  const items = [
    { id: 'fresh', timestampMs: NOW_MS - 2 * DAY },
    { id: 'edge-in', timestampMs: NOW_MS - FOURTEEN_DAYS_MS + 1000 },
    { id: 'edge-out', timestampMs: NOW_MS - FOURTEEN_DAYS_MS - 1000 },
    { id: 'old', timestampMs: NOW_MS - 30 * DAY },
  ];
  const kept = filterTrailing14Days(items, NOW_MS).map((i) => i.id);
  assert.deepEqual(kept, ['fresh', 'edge-in']);
});

test('computeStochasticSignalForSymbol discards stale news > 14 days and resolves conflicting recent headlines via EMA decay', () => {
  const news: HistoricalNewsSignalInput[] = [
    // Old bullish article > 14 days ago — MUST be ignored
    { id: 'old-bull', symbol: 'NVDA', sentimentScore: 0.95, volatilityScore: 95, timestampMs: NOW_MS - 20 * DAY },
    // Older bearish article inside 14D window (10 days ago)
    { id: 'd10-bear', symbol: 'NVDA', sentimentScore: -0.7, volatilityScore: 70, timestampMs: NOW_MS - 10 * DAY },
    // Recent bullish article inside 14D window (1 day ago) — should dominate via 3.5D EMA decay
    { id: 'd1-bull', symbol: 'NVDA', sentimentScore: 0.85, volatilityScore: 80, timestampMs: NOW_MS - 1 * DAY },
  ];

  const prices: HistoricalPricePoint[] = [
    { timestampMs: NOW_MS - 12 * DAY, price: 120 },
    { timestampMs: NOW_MS - 8 * DAY, price: 124 },
    { timestampMs: NOW_MS - 4 * DAY, price: 129 },
    { timestampMs: NOW_MS - 1 * DAY, price: 135 },
  ];

  const res = computeStochasticSignalForSymbol({
    symbol: 'NVDA',
    newsItems: news,
    pricePoints: prices,
    nowMs: NOW_MS,
  });

  assert.equal(res.mode, 'NEWS_AND_PRICE');
  assert.equal(res.newsCount14d, 2); // old-bull excluded
  assert.equal(res.bullishNewsCount, 1);
  assert.equal(res.bearishNewsCount, 1);
  assert.equal(res.hasConflictingNews, true);
  assert.ok(res.emaSentimentDrift > 0.35, `Expected positive EMA drift, got ${res.emaSentimentDrift}`);
  assert.ok(res.stochasticUpProbability > 55, `Expected P(up) > 55, got ${res.stochasticUpProbability}`);
  assert.ok(res.signal === 'BUY' || res.signal === 'STRONG BUY', `Expected BUY/STRONG BUY, got ${res.signal}`);

  // Deterministic reproducibility
  const res2 = computeStochasticSignalForSymbol({
    symbol: 'NVDA',
    newsItems: news,
    pricePoints: prices,
    nowMs: NOW_MS,
  });
  assert.equal(res.compositeScore, res2.compositeScore);
  assert.equal(res.stochasticUpProbability, res2.stochasticUpProbability);
});

test('computeStochasticSignalForSymbol falls back cleanly to PRICE_ONLY when no 14D news exists', () => {
  const prices: HistoricalPricePoint[] = [
    { timestampMs: NOW_MS - 10 * DAY, price: 100 },
    { timestampMs: NOW_MS - 7 * DAY, price: 96 },
    { timestampMs: NOW_MS - 4 * DAY, price: 91 },
    { timestampMs: NOW_MS - 1 * DAY, price: 86 },
  ];

  const res = computeStochasticSignalForSymbol({
    symbol: 'XYZ',
    newsItems: [
      { id: 'stale', symbol: 'XYZ', sentimentScore: 0.9, timestampMs: NOW_MS - 18 * DAY },
    ],
    pricePoints: prices,
    nowMs: NOW_MS,
  });

  assert.equal(res.mode, 'PRICE_ONLY');
  assert.equal(res.newsCount14d, 0);
  assert.ok(res.signal === 'SHORT' || res.signal === 'STRONG SHORT', `Expected bearish signal, got ${res.signal}`);
  assert.ok(res.stochasticUpProbability < 45);
});

test('computeStochasticSignalForSymbol returns INSUFFICIENT_DATA when neither 14D news nor quote exists', () => {
  const res = computeStochasticSignalForSymbol({
    symbol: 'EMPTY',
    newsItems: [],
    pricePoints: [],
    latestQuote: null,
    nowMs: NOW_MS,
  });

  assert.equal(res.mode, 'INSUFFICIENT_DATA');
  assert.equal(res.confidence, 0);
  assert.equal(res.signal, 'HOLD');
  assert.equal(res.realizedReturn14dPct, null);
});

test('signalStrengthRank orders STRONG BUY > BUY > HOLD > SHORT > STRONG SHORT', () => {
  assert.ok(signalStrengthRank('STRONG BUY') > signalStrengthRank('BUY'));
  assert.ok(signalStrengthRank('BUY') > signalStrengthRank('HOLD'));
  assert.ok(signalStrengthRank('HOLD') > signalStrengthRank('SHORT'));
  assert.ok(signalStrengthRank('SHORT') > signalStrengthRank('STRONG SHORT'));
});

test('sortSectorStocks sorts by ticker, exchange, price, changePct (unquoted last), and signal strength', () => {
  const base: StockTicker = {
    symbol: 'AAA',
    name: 'Test',
    exchange: 'NYSE',
    sector: 'Technology & Semiconductors',
    price: 100,
    change: 0,
    changePct: 0,
    open: 100,
    high: 100,
    low: 100,
    volume: '1M',
    marketCap: '1B',
    peRatio: 20,
    beta: 1,
    week52High: 120,
    week52Low: 80,
    algoSignal: 'HOLD',
    signalConfidence: 50,
    country: 'United States',
    hasRealQuote: true,
  };

  const rows: StockTicker[] = [
    { ...base, symbol: 'MSFT', exchange: 'NASDAQ', price: 420, changePct: 1.5, algoSignal: 'BUY' },
    { ...base, symbol: 'AAPL', exchange: 'NASDAQ', price: 0, changePct: 0, hasRealQuote: false, algoSignal: 'HOLD' },
    { ...base, symbol: 'IBM', exchange: 'NYSE', price: 210, changePct: -2.4, algoSignal: 'STRONG SHORT' },
    { ...base, symbol: 'NVDA', exchange: 'NASDAQ', price: 140, changePct: 4.2, algoSignal: 'STRONG BUY' },
  ];

  assert.deepEqual(
    sortSectorStocks(rows, 'ticker', 'asc').map((r) => r.symbol),
    ['AAPL', 'IBM', 'MSFT', 'NVDA']
  );

  // Unquoted AAPL stays at the bottom for both desc and asc numeric sorts
  assert.deepEqual(
    sortSectorStocks(rows, 'changePct', 'desc').map((r) => r.symbol),
    ['NVDA', 'MSFT', 'IBM', 'AAPL']
  );
  assert.deepEqual(
    sortSectorStocks(rows, 'changePct', 'asc').map((r) => r.symbol),
    ['IBM', 'MSFT', 'NVDA', 'AAPL']
  );
  assert.deepEqual(
    sortSectorStocks(rows, 'price', 'desc').map((r) => r.symbol),
    ['MSFT', 'IBM', 'NVDA', 'AAPL']
  );
  assert.deepEqual(
    sortSectorStocks(rows, 'signal', 'desc').map((r) => r.symbol),
    ['NVDA', 'MSFT', 'AAPL', 'IBM']
  );
  assert.deepEqual(
    sortSectorStocks(rows, 'signal', 'asc').map((r) => r.symbol),
    ['IBM', 'AAPL', 'MSFT', 'NVDA']
  );
});
