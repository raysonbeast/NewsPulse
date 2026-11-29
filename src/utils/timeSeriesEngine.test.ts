/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTimeSeriesFeatures,
  computeDeterministicArticleTrend,
  CandlePoint,
} from './timeSeriesEngine';

function makeTrendCandles(start: number, step: number, count: number): CandlePoint[] {
  const out: CandlePoint[] = [];
  for (let i = 0; i < count; i++) {
    const close = Number((start + i * step).toFixed(2));
    out.push({
      time: `D${i + 1}`,
      timestamp: 1700000000000 + i * 86400_000,
      open: Number((close - step * 0.4).toFixed(2)),
      high: Number((close + Math.abs(step) * 0.6 + 0.5).toFixed(2)),
      low: Number((close - Math.abs(step) * 0.6 - 0.5).toFixed(2)),
      close,
      volume: 1_000_000 + i * 10_000,
    });
  }
  return out;
}

test('computeTimeSeriesFeatures detects uptrend, positive return, and high range position', () => {
  const candles = makeTrendCandles(100, 2.5, 25);
  const features = computeTimeSeriesFeatures('NVDA', candles);
  assert.ok(features);
  assert.equal(features.symbol, 'NVDA');
  assert.equal(features.sampleCount, 25);
  assert.equal(features.maDirection, 'UPTREND');
  assert.ok(features.recentReturnPct > 0);
  assert.ok(features.priceVsSma20Pct > 0);
  assert.ok(features.rangePositionPct > 85);
});

test('computeTimeSeriesFeatures detects downtrend when price declines steadily', () => {
  const candles = makeTrendCandles(200, -3.0, 25);
  const features = computeTimeSeriesFeatures('TSM', candles);
  assert.ok(features);
  assert.equal(features.maDirection, 'DOWNTREND');
  assert.ok(features.recentReturnPct < 0);
  assert.ok(features.priceVsSma20Pct < 0);
  assert.ok(features.rangePositionPct < 15);
});

test('computeDeterministicArticleTrend aligns bullish headline with uptrend time series', () => {
  const features = computeTimeSeriesFeatures('NVDA', makeTrendCandles(100, 2.5, 25));
  const trend = computeDeterministicArticleTrend({
    title: 'NVIDIA shares surge to record highs after strong AI chip demand beat',
    summary: 'Datacenter GPU growth beats estimates.',
    features,
  });
  assert.equal(trend.headlineSentiment, 'BULLISH');
  assert.equal(trend.marketTrend, 'BULLISH');
  assert.equal(trend.timeSeriesAlignment, 'ALIGNED');
  assert.equal(trend.analysisSource, 'TIME_SERIES_FALLBACK');
});

test('computeDeterministicArticleTrend flags divergent bearish headline in uptrend', () => {
  const features = computeTimeSeriesFeatures('AAPL', makeTrendCandles(180, 2.0, 25));
  const trend = computeDeterministicArticleTrend({
    title: 'Apple faces new antitrust investigation and tariff risk',
    summary: 'Regulators open probe into App Store fees.',
    features,
  });
  assert.equal(trend.headlineSentiment, 'BEARISH');
  assert.equal(trend.marketTrend, 'BULLISH');
  assert.equal(trend.timeSeriesAlignment, 'DIVERGENT');
});
