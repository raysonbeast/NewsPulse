/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANONICAL_SECTORS,
  MARKET_UNIVERSE,
  MARKET_UNIVERSE_BY_SYMBOL,
} from '../data/marketUniverse.ts';
import {
  buildQuoteBatchPlan,
  computeUniverseCounts,
  computeUniverseSectorCounts,
  deriveAlgoSignalFromFeatures,
  filterSymbolUniverse,
  normalizeTickerInput,
  paginateSymbols,
  resolveStockTicker,
} from './symbolUniverse.ts';
import { mapToYahooSymbol } from './marketSymbols.ts';
import { computeDeterministicFinnhubAnalysis } from './finnhubQuote.ts';
import { INITIAL_STOCKS } from '../data/marketData.ts';

test('MARKET_UNIVERSE includes broad S&P 500, NASDAQ, and NYSE coverage without duplicates', () => {
  const counts = computeUniverseCounts(MARKET_UNIVERSE);
  assert.ok(counts['S&P 500'] >= 430, `Expected broad S&P 500 universe, got ${counts['S&P 500']}`);
  assert.ok(counts.NASDAQ >= 170, `Expected broad NASDAQ coverage, got ${counts.NASDAQ}`);
  assert.ok(counts.NYSE >= 260, `Expected broad NYSE coverage, got ${counts.NYSE}`);

  const seen = new Set<string>();
  for (const entry of MARKET_UNIVERSE) {
    assert.ok(!seen.has(entry.symbol), `Duplicate symbol found: ${entry.symbol}`);
    seen.add(entry.symbol);
  }

  // Dual membership check: AAPL is in S&P 500 + NASDAQ; BRK.B & ORCL are in S&P 500 + NYSE
  assert.equal(MARKET_UNIVERSE_BY_SYMBOL.AAPL.isSp500, true);
  assert.equal(MARKET_UNIVERSE_BY_SYMBOL.AAPL.exchange, 'NASDAQ');
  assert.equal(MARKET_UNIVERSE_BY_SYMBOL['BRK.B'].isSp500, true);
  assert.equal(MARKET_UNIVERSE_BY_SYMBOL['BRK.B'].exchange, 'NYSE');
  assert.equal(MARKET_UNIVERSE_BY_SYMBOL.ORCL.isSp500, true);
  assert.equal(MARKET_UNIVERSE_BY_SYMBOL.ORCL.exchange, 'NYSE');
});

test('filterSymbolUniverse filters accurately by S&P 500, NASDAQ, NYSE and ranks search matches', () => {
  const sp500 = filterSymbolUniverse(MARKET_UNIVERSE, { filter: 'S&P 500' });
  assert.ok(sp500.every((item) => item.isSp500));
  assert.ok(sp500.some((item) => item.symbol === 'COST'));
  assert.ok(!sp500.some((item) => item.symbol === 'SNOW'));

  const nasdaq = filterSymbolUniverse(MARKET_UNIVERSE, { filter: 'NASDAQ' });
  assert.ok(nasdaq.some((item) => item.symbol === 'NVDA'));
  assert.ok(nasdaq.some((item) => item.symbol === 'COIN'));
  assert.ok(!nasdaq.some((item) => item.symbol === 'JPM'));

  const nyse = filterSymbolUniverse(MARKET_UNIVERSE, { filter: 'NYSE' });
  assert.ok(nyse.some((item) => item.symbol === 'JPM'));
  assert.ok(nyse.some((item) => item.symbol === 'ORCL'));
  assert.ok(nyse.some((item) => item.symbol === 'SNOW'));

  // Search by company name & exact ticker priority
  const costcoMatches = filterSymbolUniverse(MARKET_UNIVERSE, { filter: 'S&P 500', query: 'costco' });
  assert.equal(costcoMatches[0]?.symbol, 'COST');

  const exactCost = filterSymbolUniverse(MARKET_UNIVERSE, { filter: 'ALL', query: 'COST <GO>' });
  assert.equal(exactCost[0]?.symbol, 'COST');

  // Explicit canonical sector assignment on every symbol in MARKET_UNIVERSE
  const validSectors = new Set<string>(CANONICAL_SECTORS);
  for (const entry of MARKET_UNIVERSE) {
    assert.ok(
      validSectors.has(entry.sector),
      `Symbol ${entry.symbol} has non-canonical sector: ${entry.sector}`
    );
  }
  const sectorCounts = computeUniverseSectorCounts(MARKET_UNIVERSE, 'ALL');
  assert.equal(
    Object.values(sectorCounts).reduce((a, b) => a + b, 0),
    MARKET_UNIVERSE.length
  );
  for (const s of CANONICAL_SECTORS) {
    assert.ok((sectorCounts[s] ?? 0) > 0, `Expected non-empty sector bucket: ${s}`);
  }

  // Search and filter directly against explicit sector field
  const healthOnly = filterSymbolUniverse(MARKET_UNIVERSE, {
    filter: 'ALL',
    sector: 'Healthcare',
  });
  assert.ok(healthOnly.some((item) => item.symbol === 'LLY'));
  assert.ok(healthOnly.every((item) => item.sector === 'Healthcare'));

  const autoSearch = filterSymbolUniverse(MARKET_UNIVERSE, {
    filter: 'ALL',
    query: 'Automobiles & EVs',
  });
  assert.ok(autoSearch.some((item) => item.symbol === 'TSLA'));
  assert.ok(autoSearch.some((item) => item.symbol === '7203'));
});

test('paginateSymbols handles bounds and slices cleanly', () => {
  const sp500 = filterSymbolUniverse(MARKET_UNIVERSE, { filter: 'S&P 500' });
  const page1 = paginateSymbols(sp500, 1, 20);
  assert.equal(page1.page, 1);
  assert.equal(page1.items.length, 20);
  assert.ok(page1.totalPages > 15);

  const clampedHigh = paginateSymbols(sp500, 9999, 20);
  assert.equal(clampedHigh.page, clampedHigh.totalPages);
  assert.ok(clampedHigh.items.length >= 1);

  const clampedLow = paginateSymbols(sp500, -3, 20);
  assert.equal(clampedLow.page, 1);
});

test('buildQuoteBatchPlan deduplicates and respects priority and maxBatchSize cap', () => {
  const batch = buildQuoteBatchPlan({
    activeSymbol: 'cost <go>',
    watchlistSymbols: ['ORCL', 'COST', 'PLTR'],
    visibleSymbols: Array.from({ length: 30 }, (_, i) => `SYM${i}`),
    tapeSymbols: ['NVDA', 'AAPL', 'MSFT'],
    maxBatchSize: 25,
  });

  assert.equal(batch.length, 25);
  assert.equal(batch[0], 'COST');
  assert.equal(batch[1], 'ORCL');
  assert.equal(batch[2], 'PLTR');
  assert.equal(new Set(batch).size, 25);
});

test('normalizeTickerInput & mapToYahooSymbol handle share classes and terminal suffixes', () => {
  assert.equal(normalizeTickerInput('  brk.b <go> '), 'BRK.B');
  assert.equal(mapToYahooSymbol('BRK.B'), 'BRK-B');
  assert.equal(mapToYahooSymbol('BF.B'), 'BF-B');
  assert.equal(mapToYahooSymbol('6758'), '6758.T');
  assert.equal(mapToYahooSymbol('BTC/USD'), 'BTC-USD');
});

test('resolveStockTicker resolves any S&P 500, NASDAQ, NYSE, or ad-hoc ticker without falling back to NVDA', () => {
  const cost = resolveStockTicker('COST', INITIAL_STOCKS);
  assert.equal(cost.symbol, 'COST');
  assert.equal(cost.name, 'Costco Wholesale Corporation');
  assert.equal(cost.exchange, 'NASDAQ');

  const adhoc = resolveStockTicker('XYZQ', INITIAL_STOCKS);
  assert.equal(adhoc.symbol, 'XYZQ');
  assert.equal(adhoc.hasRealQuote, false);
});

test('deriveAlgoSignalFromFeatures and computeDeterministicFinnhubAnalysis produce bounded quantitative outputs', () => {
  const signal = deriveAlgoSignalFromFeatures({
    symbol: 'COST',
    sampleCount: 22,
    latestClose: 910,
    recentReturnPct: 5.4,
    sma20: 875,
    priceVsSma20Pct: 4.0,
    maSlopePct: 1.2,
    maDirection: 'UPTREND',
    realizedVolatilityPct: 3.1,
    volatilityRegime: 'NORMAL',
    rangePositionPct: 92,
    periodHigh: 915,
    periodLow: 850,
    computedAt: new Date().toISOString(),
  });
  assert.equal(signal.action, 'STRONG BUY');
  assert.ok(signal.confidence >= 80);

  const fallback = computeDeterministicFinnhubAnalysis('ORCL', {
    c: 186.5,
    d: 4.8,
    dp: 2.64,
    h: 187.0,
    l: 181.5,
    o: 182.2,
    pc: 181.7,
    t: 1732400000,
  });
  assert.equal(fallback.action, 'STRONG BUY');
  assert.equal(fallback.intradayRegime, 'BREAKOUT');
  assert.ok(fallback.thesis.includes('ORCL'));
});
