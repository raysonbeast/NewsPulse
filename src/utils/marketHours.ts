/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ExchangeMarketState = 'OPEN' | 'CLOSED';

export interface UsMarketStatus {
  nyse: ExchangeMarketState;
  nasdaq: ExchangeMarketState;
  isOpen: boolean;
  weekday: string;
  etTimeLabel: string;
  minutesSinceMidnightEt: number;
}

const NY_OPEN_MINUTES = 9 * 60 + 30; // 09:30 AM ET
const NY_CLOSE_MINUTES = 16 * 60; // 04:00 PM ET

/**
 * Calculates live regular-session market hours in America/New_York time
 * for NYSE and NASDAQ:
 * - Saturday and Sunday: CLOSED
 * - Monday through Friday, 9:30 AM <= t < 4:00 PM ET: OPEN
 * - Outside 9:30 AM – 4:00 PM ET: CLOSED
 */
export function getUsEquityMarketStatus(now: Date = new Date()): UsMarketStatus {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(now);
  const partMap: Record<string, string> = {};
  for (const part of parts) {
    partMap[part.type] = part.value;
  }

  const weekday = partMap.weekday || 'Mon';
  const rawHour = Number.parseInt(partMap.hour || '0', 10);
  const hour = Number.isFinite(rawHour) ? rawHour % 24 : 0;
  const rawMinute = Number.parseInt(partMap.minute || '0', 10);
  const minute = Number.isFinite(rawMinute) ? rawMinute : 0;
  const minutesSinceMidnightEt = hour * 60 + minute;

  const isWeekend = weekday === 'Sat' || weekday === 'Sun';
  const isRegularHours =
    minutesSinceMidnightEt >= NY_OPEN_MINUTES && minutesSinceMidnightEt < NY_CLOSE_MINUTES;

  const isOpen = !isWeekend && isRegularHours;
  const state: ExchangeMarketState = isOpen ? 'OPEN' : 'CLOSED';

  const pad = (n: number) => String(n).padStart(2, '0');
  const etTimeLabel = `${weekday} ${pad(hour)}:${pad(minute)} ET`;

  return {
    nyse: state,
    nasdaq: state,
    isOpen,
    weekday,
    etTimeLabel,
    minutesSinceMidnightEt,
  };
}
