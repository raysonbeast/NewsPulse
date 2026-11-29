/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StockTicker, ForexPair, Candle } from '../data/marketData';
import { RealQuoteSnapshot, MarketDataStatus } from './timeSeriesEngine';

export interface RealForexSnapshot {
  pair: string;
  rate: number;
  change: number;
  changePct: number;
  bid: number;
  ask: number;
  high: number;
  low: number;
  dataStatus: MarketDataStatus;
  fetchedAt: string;
}

/**
 * Applies real fetched quote snapshots to the equities watchlist without fabricating random price jitter.
 */
export function applyRealQuoteSnapshotsToStocks(
  currentStocks: StockTicker[],
  quotesBySymbol: Record<string, RealQuoteSnapshot>
): { updatedStocks: StockTicker[]; flashes: Record<string, 'up' | 'down'> } {
  const flashes: Record<string, 'up' | 'down'> = {};

  const updatedStocks = currentStocks.map((stock) => {
    const q = quotesBySymbol[stock.symbol];
    if (!q || !Number.isFinite(q.price) || q.price <= 0) {
      return stock.hasRealQuote
        ? stock
        : {
            ...stock,
            dataStatus: q?.dataStatus ?? 'UNAVAILABLE',
          };
    }

    if (stock.hasRealQuote && stock.price > 0 && q.price !== stock.price) {
      flashes[stock.symbol] = q.price >= stock.price ? 'up' : 'down';
    }

    return {
      ...stock,
      price: Number(q.price.toFixed(2)),
      change: Number(q.change.toFixed(2)),
      changePct: Number(q.changePct.toFixed(2)),
      open: Number(q.open.toFixed(2)),
      high: Number(q.high.toFixed(2)),
      low: Number(q.low.toFixed(2)),
      volume: q.volume || stock.volume,
      week52High: q.week52High ?? stock.week52High,
      week52Low: q.week52Low ?? stock.week52Low,
      hasRealQuote: true,
      dataStatus: q.dataStatus,
      lastUpdatedAt: q.fetchedAt,
    };
  });

  return { updatedStocks, flashes };
}

/**
 * Applies real fetched foreign exchange rates without fabricating synthetic drift.
 */
export function applyRealForexSnapshots(
  currentForex: ForexPair[],
  snapshots: RealForexSnapshot[]
): ForexPair[] {
  const byPair = new Map<string, RealForexSnapshot>();
  for (const item of snapshots) {
    byPair.set(item.pair, item);
  }

  return currentForex.map((fx) => {
    const snap = byPair.get(fx.pair);
    if (!snap || !Number.isFinite(snap.rate) || snap.rate <= 0) {
      return fx.hasRealQuote
        ? fx
        : {
            ...fx,
            dataStatus: snap?.dataStatus ?? 'UNAVAILABLE',
          };
    }

    const precision = fx.pair.includes('JPY') ? 2 : 4;
    return {
      ...fx,
      rate: Number(snap.rate.toFixed(precision)),
      change: Number(snap.change.toFixed(precision)),
      changePct: Number(snap.changePct.toFixed(2)),
      bid: Number(snap.bid.toFixed(precision)),
      ask: Number(snap.ask.toFixed(precision)),
      high: Number(snap.high.toFixed(precision)),
      low: Number(snap.low.toFixed(precision)),
      hasRealQuote: true,
      dataStatus: snap.dataStatus,
      lastUpdatedAt: snap.fetchedAt,
    };
  });
}

/**
 * Updates only the latest bar in a real candle series with an incoming verified quote price.
 * Never injects synthetic/random volume or fabricated price noise.
 */
export function updateCandlesWithTick(
  candles: Candle[],
  latestPrice: number,
  latestVolume?: number
): Candle[] {
  if (!candles || candles.length === 0) return [];
  if (!Number.isFinite(latestPrice) || latestPrice <= 0) return candles;

  const updated = [...candles];
  const lastIndex = updated.length - 1;
  const lastCandle = { ...updated[lastIndex] };

  lastCandle.close = Number(latestPrice.toFixed(2));
  lastCandle.high = Number(Math.max(lastCandle.high, latestPrice).toFixed(2));
  lastCandle.low = Number(Math.min(lastCandle.low, latestPrice).toFixed(2));
  if (typeof latestVolume === 'number' && Number.isFinite(latestVolume) && latestVolume >= 0) {
    lastCandle.volume = Math.round(latestVolume);
  }

  updated[lastIndex] = lastCandle;
  return updated;
}
