/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StockTicker } from '../data/marketData';
import {
  MARKET_UNIVERSE,
  MARKET_UNIVERSE_BY_SYMBOL,
  MarketUniverseFilter,
  UniverseSymbolMeta,
} from '../data/marketUniverse';
import { TradeAction } from './volatilityEngine';
import { TimeSeriesFeatures } from './timeSeriesEngine';

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export const VALID_UNIVERSE_FILTERS: MarketUniverseFilter[] = [
  'ALL',
  'S&P 500',
  'NASDAQ',
  'NYSE',
  'TYO',
  'HKEX',
  'COMMODITY',
  'CRYPTO',
];

/**
 * Normalizes ticker commands such as "cost <go>" or "brk.b" into clean symbols.
 */
export function normalizeTickerInput(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (upper.endsWith('<GO>')) {
    return upper.slice(0, -4).trimEnd();
  }
  return upper;
}

/**
 * Checks whether a universe symbol matches the selected market filter.
 */
export function matchesUniverseFilter(
  entry: UniverseSymbolMeta,
  filter: MarketUniverseFilter | string
): boolean {
  const normalizedFilter = (filter || 'ALL').trim().toUpperCase();
  if (normalizedFilter === 'ALL') return true;
  if (normalizedFilter === 'S&P 500' || normalizedFilter === 'SP500') {
    return entry.isSp500;
  }
  return (
    entry.exchange.toUpperCase() === normalizedFilter ||
    entry.secondaryExchange?.toUpperCase() === normalizedFilter
  );
}

/**
 * Filters and ranks the symbol universe by exact symbol match, symbol prefix, name, or sector.
 */
export function filterSymbolUniverse(
  universe: UniverseSymbolMeta[],
  options: { filter?: MarketUniverseFilter | string; sector?: string; query?: string } = {}
): UniverseSymbolMeta[] {
  const filter = options.filter ?? 'ALL';
  const sectorFilter = (options.sector ?? 'ALL').trim().toLowerCase();
  const q = normalizeTickerInput(options.query ?? '').toLowerCase();

  const base = universe.filter((entry) => {
    if (!matchesUniverseFilter(entry, filter)) return false;
    if (sectorFilter && sectorFilter !== 'all') {
      return entry.sector.toLowerCase() === sectorFilter;
    }
    return true;
  });
  if (!q) return base;

  const scored: Array<{ entry: UniverseSymbolMeta; rank: number }> = [];
  for (const entry of base) {
    const sym = entry.symbol.toLowerCase();
    const name = entry.name.toLowerCase();
    const sector = entry.sector.toLowerCase();
    const subSector = (entry.subSector ?? '').toLowerCase();

    if (sym === q) {
      scored.push({ entry, rank: 0 });
    } else if (sym.startsWith(q)) {
      scored.push({ entry, rank: 1 });
    } else if (sym.includes(q)) {
      scored.push({ entry, rank: 2 });
    } else if (name.startsWith(q)) {
      scored.push({ entry, rank: 3 });
    } else if (name.includes(q)) {
      scored.push({ entry, rank: 4 });
    } else if (sector.includes(q)) {
      scored.push({ entry, rank: 5 });
    } else if (subSector.includes(q)) {
      scored.push({ entry, rank: 6 });
    }
  }

  scored.sort((a, b) => a.rank - b.rank || a.entry.symbol.localeCompare(b.entry.symbol));
  return scored.map((s) => s.entry);
}

/**
 * Paginates an array cleanly with 1-indexed clamped page bounds.
 */
export function paginateSymbols<T>(
  items: T[],
  requestedPage = 1,
  requestedPageSize = 20
): PaginatedResult<T> {
  const pageSize = Math.max(1, Math.min(100, Math.floor(requestedPageSize) || 20));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(requestedPage) || 1));
  const start = (page - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    page,
    pageSize,
    totalItems,
    totalPages,
  };
}

/**
 * Computes universe counts for filter badges without iterating repeatedly inside JSX.
 */
export function computeUniverseCounts(
  universe: UniverseSymbolMeta[] = MARKET_UNIVERSE
): Record<MarketUniverseFilter, number> {
  const counts: Record<MarketUniverseFilter, number> = {
    ALL: universe.length,
    'S&P 500': 0,
    NASDAQ: 0,
    NYSE: 0,
    TYO: 0,
    HKEX: 0,
    COMMODITY: 0,
    CRYPTO: 0,
  };

  for (const item of universe) {
    if (item.isSp500) counts['S&P 500']++;
    if (item.exchange === 'NASDAQ' || item.secondaryExchange === 'NASDAQ') counts.NASDAQ++;
    if (item.exchange === 'NYSE' || item.secondaryExchange === 'NYSE') counts.NYSE++;
    if (item.exchange === 'TYO') counts.TYO++;
    if (item.exchange === 'HKEX') counts.HKEX++;
    if (item.exchange === 'COMMODITY') counts.COMMODITY++;
    if (item.exchange === 'CRYPTO') counts.CRYPTO++;
  }

  return counts;
}

/**
 * Computes symbol counts per canonical sector within the selected market/exchange filter.
 */
export function computeUniverseSectorCounts(
  universe: UniverseSymbolMeta[] = MARKET_UNIVERSE,
  filter: MarketUniverseFilter | string = 'ALL'
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of universe) {
    if (!matchesUniverseFilter(item, filter)) continue;
    counts[item.sector] = (counts[item.sector] ?? 0) + 1;
  }
  return counts;
}

/**
 * Plans a bounded, deduplicated on-demand quote fetch batch prioritizing active chart symbol,
 * watchlist symbols, currently visible watch rows, and market tape leaders.
 */
export function buildQuoteBatchPlan(params: {
  activeSymbol: string;
  visibleSymbols?: string[];
  watchlistSymbols?: string[];
  tapeSymbols?: string[];
  maxBatchSize?: number;
}): string[] {
  const maxBatchSize = Math.max(1, Math.min(35, params.maxBatchSize ?? 25));
  const seen = new Set<string>();
  const batch: string[] = [];

  const pushSymbol = (raw: string | undefined) => {
    if (!raw || batch.length >= maxBatchSize) return;
    const sym = normalizeTickerInput(raw);
    if (!sym || seen.has(sym)) return;
    seen.add(sym);
    batch.push(sym);
  };

  pushSymbol(params.activeSymbol);
  for (const s of params.watchlistSymbols ?? []) pushSymbol(s);
  for (const s of params.visibleSymbols ?? []) pushSymbol(s);
  for (const s of params.tapeSymbols ?? []) pushSymbol(s);

  return batch;
}

/**
 * Computes a grounded quantitative signal from live time-series features for any universe equity.
 */
export function deriveAlgoSignalFromFeatures(
  features: TimeSeriesFeatures | null | undefined,
  fallbackSignal: TradeAction = 'HOLD',
  fallbackConfidence = 70
): { action: TradeAction; confidence: number } {
  if (!features) {
    return { action: fallbackSignal, confidence: fallbackConfidence };
  }

  const { maDirection, priceVsSma20Pct, recentReturnPct, realizedVolatilityPct } = features;
  let action: TradeAction = 'HOLD';
  let confidence = 68;

  if (maDirection === 'UPTREND' && priceVsSma20Pct >= 2.0 && recentReturnPct >= 3.0) {
    action = 'STRONG BUY';
    confidence = 88;
  } else if (maDirection === 'UPTREND' || priceVsSma20Pct >= 0.75) {
    action = 'BUY';
    confidence = 78;
  } else if (maDirection === 'DOWNTREND' && priceVsSma20Pct <= -2.0 && recentReturnPct <= -3.0) {
    action = 'STRONG SHORT';
    confidence = 86;
  } else if (maDirection === 'DOWNTREND' || priceVsSma20Pct <= -0.75) {
    action = 'SHORT';
    confidence = 76;
  }

  if (realizedVolatilityPct > 8) {
    confidence = Math.max(55, confidence - 5);
  }

  return { action, confidence };
}

/**
 * Resolves any selected ticker (core tape, S&P 500, NASDAQ, NYSE, or ad-hoc CMD > input)
 * into a complete StockTicker without falling back to an unrelated stock like NVDA.
 */
export function resolveStockTicker(
  rawSymbol: string,
  stocks: StockTicker[],
  quotesBySymbol: Record<string, StockTicker> = {},
  universeBySymbol: Record<string, UniverseSymbolMeta> = MARKET_UNIVERSE_BY_SYMBOL
): StockTicker {
  const normalized = normalizeTickerInput(rawSymbol) || 'NVDA';
  const stockMatch = stocks.find((s) => s.symbol.toUpperCase() === normalized);
  const quoteMatch = quotesBySymbol[normalized];
  const metaMatch = universeBySymbol[normalized];

  if (stockMatch) {
    if (quoteMatch?.hasRealQuote && !stockMatch.hasRealQuote) {
      return {
        ...stockMatch,
        ...quoteMatch,
        name: stockMatch.name,
        exchange: stockMatch.exchange,
        sector: stockMatch.sector,
        marketCap: stockMatch.marketCap,
        peRatio: stockMatch.peRatio,
        beta: stockMatch.beta,
        country: stockMatch.country,
      };
    }
    return stockMatch;
  }

  if (quoteMatch) {
    return {
      ...quoteMatch,
      name: metaMatch?.name ?? quoteMatch.name ?? normalized,
      exchange:
        metaMatch?.exchange ??
        (quoteMatch.exchange === 'S&P 500' ? 'NYSE' : quoteMatch.exchange ?? 'NASDAQ'),
      sector: metaMatch?.sector ?? quoteMatch.sector ?? 'US Equities',
      country: metaMatch?.country ?? quoteMatch.country ?? 'United States',
    };
  }

  if (metaMatch) {
    return {
      symbol: metaMatch.symbol,
      name: metaMatch.name,
      exchange: metaMatch.exchange,
      sector: metaMatch.sector,
      price: 0,
      change: 0,
      changePct: 0,
      open: 0,
      high: 0,
      low: 0,
      volume: 'N/A',
      marketCap: 'N/A',
      peRatio: 0,
      beta: 0,
      week52High: 0,
      week52Low: 0,
      algoSignal: 'HOLD',
      signalConfidence: 70,
      country: metaMatch.country,
      hasRealQuote: false,
      dataStatus: 'UNAVAILABLE',
      lastUpdatedAt: null,
    };
  }

  return {
    symbol: normalized,
    name: `${normalized} Security`,
    exchange: 'NASDAQ',
    sector: 'Market Equity',
    price: 0,
    change: 0,
    changePct: 0,
    open: 0,
    high: 0,
    low: 0,
    volume: 'N/A',
    marketCap: 'N/A',
    peRatio: 0,
    beta: 0,
    week52High: 0,
    week52Low: 0,
    algoSignal: 'HOLD',
    signalConfidence: 65,
    country: 'United States',
    hasRealQuote: false,
    dataStatus: 'UNAVAILABLE',
    lastUpdatedAt: null,
  };
}
