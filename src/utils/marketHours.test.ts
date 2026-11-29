/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { getUsEquityMarketStatus } from './marketHours';

test('marks NYSE and NASDAQ OPEN during regular Monday-Friday hours (9:30 AM - 4:00 PM ET)', () => {
  // Monday Nov 16, 2026 09:30:00 EST (UTC-5 -> 14:30:00Z)
  const openBell = new Date('2026-11-16T14:30:00Z');
  const statusAtOpen = getUsEquityMarketStatus(openBell);
  assert.equal(statusAtOpen.nyse, 'OPEN');
  assert.equal(statusAtOpen.nasdaq, 'OPEN');
  assert.equal(statusAtOpen.isOpen, true);

  // Midday Wednesday EDT (UTC-4 -> 17:45:00Z = 13:45 ET)
  const middaySummer = new Date('2026-07-15T17:45:00Z');
  const statusMidday = getUsEquityMarketStatus(middaySummer);
  assert.equal(statusMidday.nyse, 'OPEN');
  assert.equal(statusMidday.nasdaq, 'OPEN');

  // 15:59 ET on Friday EST (UTC-5 -> 20:59:00Z)
  const lastMinute = new Date('2026-11-20T20:59:00Z');
  const statusLastMinute = getUsEquityMarketStatus(lastMinute);
  assert.equal(statusLastMinute.nyse, 'OPEN');
  assert.equal(statusLastMinute.nasdaq, 'OPEN');
});

test('marks NYSE and NASDAQ CLOSED before 9:30 AM ET and at/after 4:00 PM ET on weekdays', () => {
  // Monday Nov 16, 2026 09:29:00 EST -> 14:29:00Z
  const preMarket = new Date('2026-11-16T14:29:00Z');
  const statusPre = getUsEquityMarketStatus(preMarket);
  assert.equal(statusPre.nyse, 'CLOSED');
  assert.equal(statusPre.nasdaq, 'CLOSED');
  assert.equal(statusPre.isOpen, false);

  // Monday Nov 16, 2026 16:00:00 EST -> 21:00:00Z
  const closingBell = new Date('2026-11-16T21:00:00Z');
  const statusClose = getUsEquityMarketStatus(closingBell);
  assert.equal(statusClose.nyse, 'CLOSED');
  assert.equal(statusClose.nasdaq, 'CLOSED');

  // Late night Tuesday EST 23:10 ET -> Wednesday 04:10Z
  const afterHours = new Date('2026-11-18T04:10:00Z');
  const statusNight = getUsEquityMarketStatus(afterHours);
  assert.equal(statusNight.nyse, 'CLOSED');
  assert.equal(statusNight.nasdaq, 'CLOSED');
});

test('marks NYSE and NASDAQ CLOSED all day on Saturday and Sunday regardless of hour', () => {
  // Saturday Nov 21, 2026 12:00:00 EST -> 17:00:00Z
  const saturdayNoon = new Date('2026-11-21T17:00:00Z');
  const satStatus = getUsEquityMarketStatus(saturdayNoon);
  assert.equal(satStatus.weekday, 'Sat');
  assert.equal(satStatus.nyse, 'CLOSED');
  assert.equal(satStatus.nasdaq, 'CLOSED');

  // Sunday Nov 22, 2026 11:00:00 EST -> 16:00:00Z
  const sundayMorning = new Date('2026-11-22T16:00:00Z');
  const sunStatus = getUsEquityMarketStatus(sundayMorning);
  assert.equal(sunStatus.weekday, 'Sun');
  assert.equal(sunStatus.nyse, 'CLOSED');
  assert.equal(sunStatus.nasdaq, 'CLOSED');
});
