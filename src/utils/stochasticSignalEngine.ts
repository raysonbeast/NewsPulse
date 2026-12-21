/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StockTicker } from '../data/marketData';
import { TradeAction } from './volatilityEngine';

export const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SENTIMENT_HALF_LIFE_DAYS = 3.5;

export type SignalModelMode = 'NEWS_AND_PRICE' | 'PRICE_ONLY' | 'INSUFFICIENT_DATA';

export type SectorSortKey = 'changePct' | 'price' | 'signal' | 'ticker' | 'exchange';
export type SortDirection = 'asc' | 'desc';

export interface HistoricalNewsSignalInput {
  id: string;
  symbol: string;
  symbols?: string[];
  sentimentScore: number; // -1.0 to +1.0
  volatilityScore?: number; // 0 to 100
  timestampMs: number;
  headline?: string;
  source?: string;
}

export interface HistoricalPricePoint {
  timestampMs: number;
  price: number;
}

export interface StochasticSignalModelResult {
  symbol: string;
  signal: TradeAction;
  confidence: number; // 0 - 100 integer
  mode: SignalModelMode;
  newsCount14d: number;
  bullishNewsCount: number;
  bearishNewsCount: number;
  neutralNewsCount: number;
  hasConflictingNews: boolean;
  emaSentimentDrift: number; // -1.0 to +1.0
  sentimentDispersion: number; // 0 to 1.0
  pricePointCount14d: number;
  realizedReturn14dPct: number | null;
  stochasticDriftPct: number | null; // 5-day forward expected return %
  stochasticVolatilityPct: number | null; // daily sigma %
  stochasticUpProbability: number; // 0 - 100 integer
  compositeScore: number; // -100 to +100
  rationale: string;
  windowDays: 14;
  computedAt: string;
}

/**
 * Safely parses a date value from RSS pubDate, ISO string, numeric ms, or Date object.
 */
export function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    // Handle Unix seconds vs milliseconds
    return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
  }
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Strictly retains only records within the trailing 14-day window relative to nowMs.
 * Discards anything older than 14 days or with invalid/unreasonably future timestamps.
 */
export function filterTrailing14Days<T extends { timestampMs: number }>(
  items: T[],
  nowMs: number = Date.now()
): T[] {
  const cutoffMs = nowMs - FOURTEEN_DAYS_MS;
  const maxFutureMs = nowMs + DAY_MS; // tolerate small timezone skew
  return items.filter(
    (item) =>
      Number.isFinite(item.timestampMs) &&
      item.timestampMs >= cutoffMs &&
      item.timestampMs <= maxFutureMs
  );
}

function hashStringToSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic Mulberry32 PRNG so Monte Carlo simulations are stable and reproducible.
 */
export function createDeterministicRng(seedInput: string): () => number {
  let a = hashStringToSeed(seedInput) || 0x9e3779b9;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function compositeScoreToSignal(score: number): TradeAction {
  if (score >= 42) return 'STRONG BUY';
  if (score >= 14) return 'BUY';
  if (score <= -42) return 'STRONG SHORT';
  if (score <= -14) return 'SHORT';
  return 'HOLD';
}

export function signalStrengthRank(action: TradeAction): number {
  switch (action) {
    case 'STRONG BUY':
      return 5;
    case 'BUY':
      return 4;
    case 'HOLD':
      return 3;
    case 'SHORT':
      return 2;
    case 'STRONG SHORT':
      return 1;
    default:
      return 0;
  }
}

function matchesSymbol(item: HistoricalNewsSignalInput, upperSymbol: string): boolean {
  if (item.symbol && item.symbol.toUpperCase() === upperSymbol) return true;
  if (Array.isArray(item.symbols)) {
    return item.symbols.some((s) => (s || '').trim().toUpperCase() === upperSymbol);
  }
  return false;
}

/**
 * Resolves conflicting 14-day news sentiment and historical price series into a single
 * deterministic signal using exponential sentiment decay + seeded geometric Brownian motion
 * (drift-diffusion) Monte Carlo simulation.
 */
export function computeStochasticSignalForSymbol(params: {
  symbol: string;
  newsItems: HistoricalNewsSignalInput[];
  pricePoints: HistoricalPricePoint[];
  latestQuote?: { price: number; changePct: number; timestampMs?: number } | null;
  nowMs?: number;
}): StochasticSignalModelResult {
  const nowMs = params.nowMs ?? Date.now();
  const upperSymbol = params.symbol.trim().toUpperCase();
  const computedAt = new Date(nowMs).toISOString();

  // 1. Strictly filter news to trailing 14 days for this symbol
  const matchingNews = filterTrailing14Days(
    params.newsItems.filter((item) => matchesSymbol(item, upperSymbol)),
    nowMs
  );

  // Deduplicate news items by id
  const dedupedNewsMap = new Map<string, HistoricalNewsSignalInput>();
  for (const item of matchingNews) {
    if (!dedupedNewsMap.has(item.id)) {
      dedupedNewsMap.set(item.id, item);
    }
  }
  const news14d = Array.from(dedupedNewsMap.values()).sort(
    (a, b) => b.timestampMs - a.timestampMs
  );

  let bullishNewsCount = 0;
  let bearishNewsCount = 0;
  let neutralNewsCount = 0;
  let weightedSum = 0;
  let weightTotal = 0;

  const decayLambda = Math.LN2 / SENTIMENT_HALF_LIFE_DAYS;

  for (const article of news14d) {
    const score = clamp(Number.isFinite(article.sentimentScore) ? article.sentimentScore : 0, -1, 1);
    if (score >= 0.12) bullishNewsCount++;
    else if (score <= -0.12) bearishNewsCount++;
    else neutralNewsCount++;

    const ageDays = Math.max(0, (nowMs - article.timestampMs) / DAY_MS);
    const recencyWeight = Math.exp(-decayLambda * ageDays);
    const volFactor = clamp((article.volatilityScore ?? 55) / 60, 0.5, 1.75);
    const w = recencyWeight * volFactor;

    weightedSum += score * w;
    weightTotal += w;
  }

  const emaSentimentDrift = weightTotal > 0 ? weightedSum / weightTotal : 0;

  let sentimentDispersion = 0;
  if (news14d.length >= 2 && weightTotal > 0) {
    let varSum = 0;
    for (const article of news14d) {
      const score = clamp(Number.isFinite(article.sentimentScore) ? article.sentimentScore : 0, -1, 1);
      const ageDays = Math.max(0, (nowMs - article.timestampMs) / DAY_MS);
      const recencyWeight = Math.exp(-decayLambda * ageDays);
      const volFactor = clamp((article.volatilityScore ?? 55) / 60, 0.5, 1.75);
      const w = recencyWeight * volFactor;
      varSum += w * (score - emaSentimentDrift) ** 2;
    }
    sentimentDispersion = clamp(Math.sqrt(varSum / weightTotal), 0, 1);
  }

  const hasConflictingNews = bullishNewsCount > 0 && bearishNewsCount > 0;

  // 2. Strictly filter price history to trailing 14 days
  const rawPrices: HistoricalPricePoint[] = params.pricePoints
    .filter((p) => Number.isFinite(p.price) && p.price > 0)
    .map((p) => ({ timestampMs: p.timestampMs, price: p.price }));

  if (params.latestQuote && Number.isFinite(params.latestQuote.price) && params.latestQuote.price > 0) {
    rawPrices.push({
      timestampMs: params.latestQuote.timestampMs ?? nowMs,
      price: params.latestQuote.price,
    });
  }

  const validPrices = filterTrailing14Days(rawPrices, nowMs).sort(
    (a, b) => a.timestampMs - b.timestampMs
  );

  // Deduplicate identical-minute samples keeping latest price
  const prices14d: HistoricalPricePoint[] = [];
  for (const pt of validPrices) {
    const prev = prices14d[prices14d.length - 1];
    if (prev && Math.abs(pt.timestampMs - prev.timestampMs) < 60_000) {
      prev.price = pt.price;
      prev.timestampMs = pt.timestampMs;
    } else {
      prices14d.push({ ...pt });
    }
  }

  const hasPriceSeries = prices14d.length >= 2;
  const hasLatestQuote = Boolean(
    params.latestQuote && Number.isFinite(params.latestQuote.price) && params.latestQuote.price > 0
  );

  if (news14d.length === 0 && !hasPriceSeries && !hasLatestQuote) {
    return {
      symbol: upperSymbol,
      signal: 'HOLD',
      confidence: 0,
      mode: 'INSUFFICIENT_DATA',
      newsCount14d: 0,
      bullishNewsCount: 0,
      bearishNewsCount: 0,
      neutralNewsCount: 0,
      hasConflictingNews: false,
      emaSentimentDrift: 0,
      sentimentDispersion: 0,
      pricePointCount14d: prices14d.length,
      realizedReturn14dPct: null,
      stochasticDriftPct: null,
      stochasticVolatilityPct: null,
      stochasticUpProbability: 50,
      compositeScore: 0,
      rationale: 'Awaiting live quote or trailing 14-day historical records.',
      windowDays: 14,
      computedAt,
    };
  }

  // 3. Estimate drift (mu) and volatility (sigma) from 14D log returns
  let realizedReturn14dPct: number | null = null;
  let dailyDriftMu = 0;
  let dailySigma = 0.018; // sensible conservative equity baseline when only 1 snapshot exists

  if (hasPriceSeries) {
    const first = prices14d[0].price;
    const last = prices14d[prices14d.length - 1].price;
    realizedReturn14dPct = ((last - first) / first) * 100;

    const scaledReturns: number[] = [];
    for (let i = 1; i < prices14d.length; i++) {
      const prev = prices14d[i - 1];
      const curr = prices14d[i];
      if (prev.price <= 0 || curr.price <= 0) continue;
      const dtDays = Math.max(0.15, (curr.timestampMs - prev.timestampMs) / DAY_MS);
      const logRet = Math.log(curr.price / prev.price);
      // Normalize return to per-day equivalent, bounded for stability
      scaledReturns.push(clamp(logRet / Math.sqrt(dtDays), -0.15, 0.15));
    }

    const totalDays = Math.max(
      0.5,
      (prices14d[prices14d.length - 1].timestampMs - prices14d[0].timestampMs) / DAY_MS
    );
    const totalLogRet = Math.log(last / first);
    dailyDriftMu = clamp(totalLogRet / totalDays, -0.04, 0.04);

    if (scaledReturns.length >= 2) {
      const mean = scaledReturns.reduce((a, b) => a + b, 0) / scaledReturns.length;
      const variance =
        scaledReturns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (scaledReturns.length - 1);
      dailySigma = clamp(Math.sqrt(variance), 0.006, 0.09);
    } else if (hasLatestQuote && params.latestQuote) {
      dailySigma = clamp(Math.abs(params.latestQuote.changePct) / 100 * 0.9 + 0.012, 0.008, 0.075);
    }
  } else if (hasLatestQuote && params.latestQuote) {
    // Only single quote available: treat intraday % move as dampened 1-day drift
    realizedReturn14dPct = Number(params.latestQuote.changePct.toFixed(2));
    const singleRet = clamp(params.latestQuote.changePct / 100, -0.12, 0.12);
    dailyDriftMu = clamp(singleRet * 0.35, -0.025, 0.025);
    dailySigma = clamp(Math.abs(singleRet) * 0.8 + 0.014, 0.01, 0.07);
  }

  // Blend sentiment drift into GBM drift when 14D news is present (Bayesian-inspired tilt)
  const newsWeight =
    news14d.length > 0 ? clamp(0.28 + Math.min(news14d.length, 6) * 0.05, 0.3, 0.55) : 0;
  const sentimentDriftDaily = emaSentimentDrift * 0.012; // max +/-1.2% daily drift contribution
  const blendedMu = hasPriceSeries || hasLatestQuote
    ? dailyDriftMu * (1 - newsWeight) + sentimentDriftDaily * newsWeight
    : sentimentDriftDaily;

  // 4. Deterministic Geometric Brownian Motion Monte Carlo (128 paths, 5-day horizon)
  const paths = 128;
  const horizonDays = 5;
  const dt = 1;
  const dayBucket = Math.floor(nowMs / (6 * 60 * 60 * 1000)); // stable within 6h bucket
  const rng = createDeterministicRng(`${upperSymbol}:${dayBucket}:${news14d.length}:${prices14d.length}`);

  let upPaths = 0;
  let sumTerminalRet = 0;
  const driftTerm = (blendedMu - 0.5 * dailySigma * dailySigma) * dt;
  const volTerm = dailySigma * Math.sqrt(dt);

  for (let p = 0; p < paths; p++) {
    let logS = 0;
    for (let step = 0; step < horizonDays; step++) {
      logS += driftTerm + volTerm * sampleStandardNormal(rng);
    }
    const terminalRet = Math.exp(logS) - 1;
    if (terminalRet > 0) upPaths++;
    sumTerminalRet += terminalRet;
  }

  const stochasticUpProbability = Math.round((upPaths / paths) * 100);
  const stochasticDriftPct = Number(((sumTerminalRet / paths) * 100).toFixed(2));
  const stochasticVolatilityPct = Number((dailySigma * 100).toFixed(2));

  // 5. Composite score combining stochastic drift-diffusion probability + 14D EMA sentiment
  const probComponent = (stochasticUpProbability - 50) * 1.65; // -82.5 .. +82.5
  const driftComponent = clamp(stochasticDriftPct * 4.5, -35, 35);
  const sentimentComponent = emaSentimentDrift * 45; // -45 .. +45

  const rawComposite =
    news14d.length > 0 && (hasPriceSeries || hasLatestQuote)
      ? probComponent * 0.45 + driftComponent * 0.25 + sentimentComponent * 0.30
      : news14d.length > 0
      ? sentimentComponent * 0.75 + probComponent * 0.25
      : probComponent * 0.65 + driftComponent * 0.35;

  const compositeScore = Number(clamp(rawComposite, -100, 100).toFixed(1));
  const signal = compositeScoreToSignal(compositeScore);

  const mode: SignalModelMode = news14d.length > 0 ? 'NEWS_AND_PRICE' : 'PRICE_ONLY';

  // 6. Confidence score calibrated by evidence richness & penalized by headline conflict/volatility
  let confidence = mode === 'NEWS_AND_PRICE' ? 58 : 48;
  confidence += Math.min(20, Math.abs(compositeScore) * 0.36);
  if (hasPriceSeries) confidence += Math.min(12, prices14d.length * 1.5);
  if (news14d.length > 0) confidence += Math.min(10, news14d.length * 2.5);
  if (hasConflictingNews) confidence -= Math.round(sentimentDispersion * 16 + 4);
  if (dailySigma > 0.04) confidence -= 6;
  confidence = Math.round(clamp(confidence, 32, 95));

  const rationaleParts: string[] = [];
  if (mode === 'NEWS_AND_PRICE') {
    rationaleParts.push(
      `${news14d.length} article${news14d.length === 1 ? '' : 's'} in 14D (${bullishNewsCount}B/${bearishNewsCount}S/${neutralNewsCount}N${
        hasConflictingNews ? ', conflict resolved via 3.5D EMA decay' : ''
      })`
    );
    rationaleParts.push(`EMA drift ${emaSentimentDrift >= 0 ? '+' : ''}${emaSentimentDrift.toFixed(2)}`);
  } else {
    rationaleParts.push('No 14D news; using price-based stochastic trend');
  }
  rationaleParts.push(
    `GBM 5D P(up)=${stochasticUpProbability}% (${stochasticDriftPct >= 0 ? '+' : ''}${stochasticDriftPct.toFixed(
      2
    )}% exp., σ=${stochasticVolatilityPct.toFixed(1)}%/d)`
  );

  return {
    symbol: upperSymbol,
    signal,
    confidence,
    mode,
    newsCount14d: news14d.length,
    bullishNewsCount,
    bearishNewsCount,
    neutralNewsCount,
    hasConflictingNews,
    emaSentimentDrift: Number(emaSentimentDrift.toFixed(2)),
    sentimentDispersion: Number(sentimentDispersion.toFixed(2)),
    pricePointCount14d: prices14d.length,
    realizedReturn14dPct:
      realizedReturn14dPct !== null ? Number(realizedReturn14dPct.toFixed(2)) : null,
    stochasticDriftPct,
    stochasticVolatilityPct,
    stochasticUpProbability,
    compositeScore,
    rationale: rationaleParts.join(' · '),
    windowDays: 14,
    computedAt,
  };
}

/**
 * Sorts stocks inside a sector card by the selected column and direction.
 * Unquoted stocks (missing price / changePct) are always placed at the bottom on numeric sorts.
 */
export function sortSectorStocks(
  stocks: StockTicker[],
  sortKey: SectorSortKey,
  sortDir: SortDirection,
  signalModels?: Record<string, StochasticSignalModelResult>
): StockTicker[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...stocks].sort((a, b) => {
    if (sortKey === 'ticker') {
      return a.symbol.localeCompare(b.symbol) * dir;
    }
    if (sortKey === 'exchange') {
      const cmp = a.exchange.localeCompare(b.exchange) * dir;
      return cmp !== 0 ? cmp : a.symbol.localeCompare(b.symbol);
    }
    if (sortKey === 'price') {
      const aHas = Boolean(a.hasRealQuote && a.price > 0);
      const bHas = Boolean(b.hasRealQuote && b.price > 0);
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (!aHas && !bHas) return a.symbol.localeCompare(b.symbol);
      const diff = (a.price - b.price) * dir;
      return diff !== 0 ? diff : a.symbol.localeCompare(b.symbol);
    }
    if (sortKey === 'changePct') {
      const aHas = Boolean(a.hasRealQuote && a.price > 0);
      const bHas = Boolean(b.hasRealQuote && b.price > 0);
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (!aHas && !bHas) return a.symbol.localeCompare(b.symbol);
      const diff = (a.changePct - b.changePct) * dir;
      return diff !== 0 ? diff : a.symbol.localeCompare(b.symbol);
    }
    if (sortKey === 'signal') {
      const aModel = signalModels?.[a.symbol.toUpperCase()];
      const bModel = signalModels?.[b.symbol.toUpperCase()];
      const aSig = aModel?.signal ?? a.algoSignal;
      const bSig = bModel?.signal ?? b.algoSignal;
      const rankDiff = (signalStrengthRank(aSig) - signalStrengthRank(bSig)) * dir;
      if (rankDiff !== 0) return rankDiff;
      const confA = aModel?.confidence ?? a.signalConfidence ?? 0;
      const confB = bModel?.confidence ?? b.signalConfidence ?? 0;
      const confDiff = (confA - confB) * dir;
      return confDiff !== 0 ? confDiff : a.symbol.localeCompare(b.symbol);
    }
    return 0;
  });
}
