/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBAL_FINANCIAL_HUBS,
  ISO_NUMERIC_TO_SOVEREIGN_ID,
  shouldShowHubLabel,
  shouldShowSecondaryCountryLabels,
} from './worldMapGeo';

test('GLOBAL_FINANCIAL_HUBS includes all 10 required major global financial centers', () => {
  const cities = GLOBAL_FINANCIAL_HUBS.map((h) => h.city);
  for (const expected of [
    'New York',
    'London',
    'Frankfurt',
    'Zurich',
    'Tokyo',
    'Singapore',
    'Hong Kong',
    'Shanghai',
    'Mumbai',
    'Sydney',
  ]) {
    assert.ok(cities.includes(expected), `Missing hub: ${expected}`);
  }
});

test('progressive zoom detail hides secondary labels at default zoom and reveals them when zoomed in', () => {
  const frankfurt = GLOBAL_FINANCIAL_HUBS.find((h) => h.city === 'Frankfurt')!;
  const nyc = GLOBAL_FINANCIAL_HUBS.find((h) => h.city === 'New York')!;

  assert.equal(shouldShowHubLabel(nyc, 1.0, false), false);
  assert.equal(shouldShowHubLabel(nyc, 1.3, false), true);
  assert.equal(shouldShowHubLabel(frankfurt, 1.3, false), false);
  assert.equal(shouldShowHubLabel(frankfurt, 1.8, false), true);
  assert.equal(shouldShowHubLabel(frankfurt, 1.0, true), true);

  assert.equal(shouldShowSecondaryCountryLabels(1.0), false);
  assert.equal(shouldShowSecondaryCountryLabels(1.8), true);
});

test('ISO numeric mapping covers sovereign risk countries', () => {
  assert.equal(ISO_NUMERIC_TO_SOVEREIGN_ID['840'], 'usa');
  assert.equal(ISO_NUMERIC_TO_SOVEREIGN_ID['158'], 'taiwan');
  assert.equal(ISO_NUMERIC_TO_SOVEREIGN_ID['392'], 'japan');
});
