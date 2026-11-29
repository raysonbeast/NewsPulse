/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateVisibleWindow,
  computePanStepBars,
  computePriceBounds,
  clampChartZoom,
} from './chartViewport';
import { Candle } from '../data/marketData';

test('calculateVisibleWindow returns full range at 1.0x zoom and narrows cleanly on zoom in', () => {
  const full = calculateVisibleWindow(50, 1.0, 0);
  assert.equal(full.startIndex, 0);
  assert.equal(full.endIndex, 50);
  assert.equal(full.visibleCount, 50);

  const zoomed = calculateVisibleWindow(50, 2.5, 0);
  assert.equal(zoomed.visibleCount, 20);
  assert.equal(zoomed.startIndex, 30);
  assert.equal(zoomed.endIndex, 50);

  const panned = calculateVisibleWindow(50, 2.5, 10);
  assert.equal(panned.visibleCount, 20);
  assert.equal(panned.startIndex, 20);
  assert.equal(panned.endIndex, 40);

  // Clamping beyond oldest candle stops at index 0
  const maxPanned = calculateVisibleWindow(50, 2.5, 999);
  assert.equal(maxPanned.startIndex, 0);
  assert.equal(maxPanned.endIndex, 20);
});

test('clampChartZoom bounds zoom within [1.0, 6.0]', () => {
  assert.equal(clampChartZoom(0.4), 1.0);
  assert.equal(clampChartZoom(2.35), 2.35);
  assert.equal(clampChartZoom(12.0), 6.0);
});

test('computePriceBounds computes tight padded bounds for visible candles', () => {
  const sample: Candle[] = [
    { time: '10:00', timestamp: 1, open: 120, high: 124, low: 119, close: 123, volume: 1000 },
    { time: '10:05', timestamp: 2, open: 123, high: 126, low: 121, close: 125, volume: 1200 },
  ];
  const bounds = computePriceBounds(sample);
  assert.ok(bounds.minPrice < 119);
  assert.ok(bounds.maxPrice > 126);
  assert.ok(bounds.priceRange > 7 && bounds.priceRange < 12);
});

test('computePanStepBars scales pixel drag distance by visible bar count', () => {
  const step = computePanStepBars(60, 600, 20);
  assert.equal(step, 2);
});
