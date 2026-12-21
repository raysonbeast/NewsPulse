/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalSectorBucket,
  groupStocksIntoSectors,
  SECTOR_DEFINITIONS,
} from './sectorGrouping';
import { INITIAL_STOCKS, StockTicker } from '../data/marketData';

test('canonicalSectorBucket maps stocks and news sector strings to the 8 canonical buckets', () => {
  assert.equal(canonicalSectorBucket('Technology - Semiconductors', 'NVDA'), 'TECH_SEMI');
  assert.equal(canonicalSectorBucket('Energy - Crude Oil', 'XOM'), 'ENERGY_COMMODITIES');
  assert.equal(canonicalSectorBucket('Electric Vehicles & Clean Tech', 'TSLA'), 'AUTOS_EV');
  assert.equal(canonicalSectorBucket('Financials - Banking', 'JPM'), 'FINANCIALS');
  assert.equal(canonicalSectorBucket('Aerospace & Defense', 'LMT'), 'INDUSTRIALS_DEFENSE');
  assert.equal(canonicalSectorBucket('Consumer Discretionary - Retail', 'WMT'), 'CONSUMER_RETAIL');
  assert.equal(canonicalSectorBucket('Healthcare - Pharmaceuticals'), 'HEALTHCARE');
  assert.equal(canonicalSectorBucket('Macro - Monetary Policy'), 'GLOBAL_MACRO');
  assert.equal(canonicalSectorBucket('Semiconductor Supply Chain'), 'TECH_SEMI');
});

test('groupStocksIntoSectors produces all 8 sectors, merges watchlist, and computes avg % change and top mover', () => {
  const tape: StockTicker[] = INITIAL_STOCKS.map((s) => ({
    ...s,
    hasRealQuote: s.symbol === 'NVDA' || s.symbol === 'AAPL' || s.symbol === 'XOM',
    changePct: s.symbol === 'NVDA' ? 4.0 : s.symbol === 'AAPL' ? -2.0 : s.symbol === 'XOM' ? 1.5 : 0,
  }));

  const groups = groupStocksIntoSectors({
    tapeStocks: tape,
    watchlistSymbols: ['LLY', 'GS'],
    quotesBySymbol: {
      LLY: {
        ...tape[0],
        symbol: 'LLY',
        name: 'Eli Lilly and Co.',
        sector: 'Healthcare',
        exchange: 'NYSE',
        price: 890,
        changePct: 3.25,
        hasRealQuote: true,
        algoSignal: 'STRONG BUY',
      },
    },
  });

  assert.equal(groups.length, SECTOR_DEFINITIONS.length);
  assert.equal(groups.length, 8);

  const tech = groups.find((g) => g.definition.id === 'TECH_SEMI')!;
  assert.equal(tech.quotedCount, 2);
  assert.equal(tech.avgChangePct, 1.0); // (4.0 + (-2.0)) / 2
  assert.equal(tech.topMover?.symbol, 'NVDA');

  const health = groups.find((g) => g.definition.id === 'HEALTHCARE')!;
  assert.ok(health.stocks.some((s) => s.symbol === 'LLY'));
  assert.equal(health.avgChangePct, 3.25);
  assert.equal(health.topMover?.symbol, 'LLY');

  const financials = groups.find((g) => g.definition.id === 'FINANCIALS')!;
  assert.ok(financials.stocks.some((s) => s.symbol === 'JPM'));
  assert.ok(financials.stocks.some((s) => s.symbol === 'GS'));
});

test('groupStocksIntoSectors returns null avgChangePct and topMover when no real quotes are available yet', () => {
  const tape: StockTicker[] = INITIAL_STOCKS.map((s) => ({
    ...s,
    price: 0,
    change: 0,
    changePct: 0,
    hasRealQuote: false,
  }));

  const groups = groupStocksIntoSectors({ tapeStocks: tape, includeBenchmarks: false });
  for (const group of groups) {
    assert.equal(group.quotedCount, 0);
    assert.equal(group.avgChangePct, null);
    assert.equal(group.topMover, null);
  }
});

test('groupStocksIntoSectors with includeAllUniverse covers all 561 tickers with zero duplicates', () => {
  const tape: StockTicker[] = INITIAL_STOCKS.map((s) => ({
    ...s,
    price: 0,
    change: 0,
    changePct: 0,
    hasRealQuote: false,
  }));

  const groups = groupStocksIntoSectors({
    tapeStocks: tape,
    includeBenchmarks: true,
    includeAllUniverse: true,
  });

  const allSymbols = groups.flatMap((g) => g.stocks.map((s) => s.symbol));
  assert.equal(allSymbols.length, 561);
  assert.equal(new Set(allSymbols).size, 561);
  for (const g of groups) {
    assert.ok(g.stocks.length > 0, `Sector ${g.definition.id} should be non-empty`);
  }
});
