/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMarketHeadline } from './volatilityEngine.ts';

test('analyzeMarketHeadline detects high-volatility tariff/sanction news and issues SHORT signal', () => {
  const result = analyzeMarketHeadline(
    'US Announces New Tariff Sanction Blockade on Chip Equipment Imports',
    'Semiconductor trade restrictions curb export revenue for global chipmakers.'
  );

  assert.ok(result.volatilityScore >= 65, `Expected volatility >= 65, got ${result.volatilityScore}`);
  assert.ok(result.impactScore >= 60, `Expected impact >= 60, got ${result.impactScore}`);
  assert.ok(result.primaryAction === 'SHORT' || result.primaryAction === 'STRONG SHORT', `Expected SHORT, got ${result.primaryAction}`);
  assert.equal(result.primarySector, 'Technology - Semiconductors');
  assert.equal(result.isMacroFallback, true);
  assert.ok(result.affectedTickers.length > 0);
  assert.equal(result.affectedTickers[0].symbol, 'QQQ');
  assert.equal(result.affectedTickers[0].isMacroBenchmark, true);
  assert.ok(result.targetPriceDelta < 0, 'Target price delta should be negative on short');
});

test('analyzeMarketHeadline detects positive breakthrough news and issues BUY signal', () => {
  const result = analyzeMarketHeadline(
    'NVIDIA Unveils Quantum AI Breakthrough with Record Surge in Hyperscale Orders',
    'Tech giant beats guidance with massive upgrade in cloud data center demand.'
  );

  assert.ok(result.volatilityScore >= 60);
  assert.ok(result.sentimentScore > 0, 'Sentiment should be positive');
  assert.ok(result.primaryAction === 'BUY' || result.primaryAction === 'STRONG BUY', `Expected BUY, got ${result.primaryAction}`);
  assert.ok(result.targetPriceDelta > 0, 'Target price delta should be positive');
  assert.ok(result.stopLossPct > 0);
});

test('analyzeMarketHeadline categorizes defense and crude oil sectors correctly using macro benchmarks when no company is named', () => {
  const defenseResult = analyzeMarketHeadline('Escalation in Black Sea triggers emergency missile defense orders');
  assert.equal(defenseResult.primarySector, 'Aerospace & Defense');
  assert.equal(defenseResult.isMacroFallback, true);
  assert.equal(defenseResult.targetSymbol, 'SPY');

  const oilResult = analyzeMarketHeadline('OPEC announces surprise crude oil production cut amidst supply crisis');
  assert.equal(oilResult.primarySector, 'Energy - Crude Oil');
  assert.equal(oilResult.isMacroFallback, true);
  assert.equal(oilResult.targetSymbol, 'CL.1');
});

test('analyzeMarketHeadline bounds scores within valid limits', () => {
  const neutralResult = analyzeMarketHeadline('Regular trading session closes with steady index volume');
  assert.ok(neutralResult.volatilityScore >= 15 && neutralResult.volatilityScore <= 99);
  assert.ok(neutralResult.impactScore >= 20 && neutralResult.impactScore <= 99);
  assert.ok(neutralResult.sentimentScore >= -1.0 && neutralResult.sentimentScore <= 1.0);
});

test('analyzeMarketHeadline prioritizes explicit entities and avoids substring false positives like ai in pain', () => {
  const teslaNews = analyzeMarketHeadline(
    "Elon Musk's Tesla and SpaceX Each Formed a Special Committee to Explore a Merger as His AI Spending Accelerates."
  );
  assert.equal(teslaNews.targetSymbol, 'TSLA');

  const housingNews = analyzeMarketHeadline(
    'Mortgage Rates Have Jumped More Than 1 Point Since February. Home Depot and Lowe’s Shareholders Are Feeling the Pain.'
  );
  assert.equal(housingNews.targetSymbol, 'HD');
  assert.notEqual(housingNews.targetSymbol, 'NVDA');
});
