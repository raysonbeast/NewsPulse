/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface CandlePoint {
  time: string;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type MaDirection = 'UPTREND' | 'DOWNTREND' | 'FLAT';
export type VolatilityRegime = 'LOW' | 'NORMAL' | 'ELEVATED' | 'HIGH';
export type HeadlineSentiment = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type MarketTrend = 'BULLISH' | 'BEARISH' | 'SIDEWAYS';
export type TimeSeriesAlignment = 'ALIGNED' | 'DIVERGENT' | 'NEUTRAL';

export interface TimeSeriesFeatures {
  symbol: string;
  sampleCount: number;
  latestClose: number;
  recentReturnPct: number;
  sma20: number;
  priceVsSma20Pct: number;
  maSlopePct: number;
  maDirection: MaDirection;
  realizedVolatilityPct: number;
  volatilityRegime: VolatilityRegime;
  rangePositionPct: number;
  periodHigh: number;
  periodLow: number;
  computedAt: string;
}

export interface ArticleTrendAnalysis {
  targetSymbol?: string;
  headlineSentiment: HeadlineSentiment;
  catalystType: string;
  marketTrend: MarketTrend;
  timeSeriesAlignment: TimeSeriesAlignment;
  confidence: number;
  volatilityScore: number;
  rationale: string;
  analysisSource?: 'GEMINI' | 'TIME_SERIES_FALLBACK';
  model?: string;
  analyzedAt?: string;
  features?: TimeSeriesFeatures | null;
}

export type MarketDataStatus = 'LIVE' | 'LAST_CLOSE' | 'UNCONFIGURED' | 'UNAVAILABLE';

export interface RealQuoteSnapshot {
  symbol: string;
  yahooSymbol: string;
  price: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: string;
  rawVolume: number;
  week52High?: number;
  week52Low?: number;
  marketState?: string;
  dataStatus: MarketDataStatus;
  quoteTimestamp: number;
  fetchedAt: string;
}

/**
 * Computes time series quantitative features from historical OHLCV candles.
 */
export function computeTimeSeriesFeatures(
  symbol: string,
  candles: CandlePoint[],
  now: Date = new Date()
): TimeSeriesFeatures | null {
  const valid = candles.filter(
    (c) =>
      Number.isFinite(c.close) &&
      c.close > 0 &&
      Number.isFinite(c.high) &&
      Number.isFinite(c.low)
  );
  if (valid.length === 0) return null;

  const latestClose = valid[valid.length - 1].close;
  const lookbackIdx = Math.max(0, valid.length - Math.min(20, valid.length));
  const baselineClose = valid[lookbackIdx].close;
  const recentReturnPct =
    baselineClose > 0 ? ((latestClose - baselineClose) / baselineClose) * 100 : 0;

  // SMA20 (or available tail average if < 20 bars)
  const smaWindow = valid.slice(-Math.min(20, valid.length));
  const sma20 = smaWindow.reduce((sum, c) => sum + c.close, 0) / smaWindow.length;
  const priceVsSma20Pct = sma20 > 0 ? ((latestClose - sma20) / sma20) * 100 : 0;

  // SMA slope comparing latest SMA20 vs prior SMA20 shifted by 5 bars (or available offset)
  const shift = Math.min(5, Math.max(1, valid.length - 1));
  const priorEnd = Math.max(1, valid.length - shift);
  const priorStart = Math.max(0, priorEnd - Math.min(20, priorEnd));
  const priorSlice = valid.slice(priorStart, priorEnd);
  const priorSma =
    priorSlice.length > 0
      ? priorSlice.reduce((sum, c) => sum + c.close, 0) / priorSlice.length
      : sma20;
  const maSlopePct = priorSma > 0 ? ((sma20 - priorSma) / priorSma) * 100 : 0;

  let maDirection: MaDirection = 'FLAT';
  if (priceVsSma20Pct > 0.35 && maSlopePct >= -0.1) {
    maDirection = 'UPTREND';
  } else if (priceVsSma20Pct < -0.35 && maSlopePct <= 0.1) {
    maDirection = 'DOWNTREND';
  } else if (maSlopePct > 0.4) {
    maDirection = 'UPTREND';
  } else if (maSlopePct < -0.4) {
    maDirection = 'DOWNTREND';
  }

  // Realized volatility (sample std dev of bar-to-bar percentage returns, scaled by sqrt(20) window)
  const returns: number[] = [];
  for (let i = 1; i < valid.length; i++) {
    const prev = valid[i - 1].close;
    const curr = valid[i].close;
    if (prev > 0) {
      returns.push(((curr - prev) / prev) * 100);
    }
  }

  let realizedVolatilityPct = 0;
  if (returns.length >= 2) {
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance =
      returns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (returns.length - 1);
    const barStd = Math.sqrt(variance);
    realizedVolatilityPct = barStd * Math.sqrt(Math.min(20, returns.length));
  }

  let volatilityRegime: VolatilityRegime = 'NORMAL';
  if (realizedVolatilityPct >= 10) volatilityRegime = 'HIGH';
  else if (realizedVolatilityPct >= 5.5) volatilityRegime = 'ELEVATED';
  else if (realizedVolatilityPct < 2.2) volatilityRegime = 'LOW';

  // Period high/low & range position
  let periodHigh = valid[0].high;
  let periodLow = valid[0].low;
  for (const c of valid) {
    if (c.high > periodHigh) periodHigh = c.high;
    if (c.low < periodLow) periodLow = c.low;
  }
  const span = periodHigh - periodLow;
  const rangePositionPct =
    span > 0 ? Math.max(0, Math.min(100, ((latestClose - periodLow) / span) * 100)) : 50;

  return {
    symbol: symbol.toUpperCase(),
    sampleCount: valid.length,
    latestClose: Number(latestClose.toFixed(2)),
    recentReturnPct: Number(recentReturnPct.toFixed(2)),
    sma20: Number(sma20.toFixed(2)),
    priceVsSma20Pct: Number(priceVsSma20Pct.toFixed(2)),
    maSlopePct: Number(maSlopePct.toFixed(2)),
    maDirection,
    realizedVolatilityPct: Number(realizedVolatilityPct.toFixed(2)),
    volatilityRegime,
    rangePositionPct: Number(rangePositionPct.toFixed(1)),
    periodHigh: Number(periodHigh.toFixed(2)),
    periodLow: Number(periodLow.toFixed(2)),
    computedAt: now.toISOString(),
  };
}

const BULLISH_WORDS = [
  'surge', 'jump', 'rally', 'record', 'beat', 'beats', 'boost', 'upgrade', 'expansion',
  'approval', 'buyback', 'partnership', 'breakthrough', 'bullish', 'outperform', 'gain',
  'gains', 'soar', 'soars', 'rises', 'rise', 'higher', 'growth', 'strong',
];

const BEARISH_WORDS = [
  'tariff', 'tariffs', 'sanction', 'sanctions', 'plunge', 'slump', 'sink', 'drop',
  'drops', 'fall', 'falls', 'lower', 'investigation', 'probe', 'ban', 'downgrade',
  'misses', 'slashes', 'warning', 'risk', 'crisis', 'recession', 'selloff', 'loss',
  'losses', 'cut', 'cuts', 'decline', 'declines', 'weak',
];

export function detectCatalystType(text: string): string {
  const lower = text.toLowerCase();
  if (/earnings|revenue|eps|guidance|quarter|q[1-4]|profit/.test(lower)) return 'EARNINGS';
  if (/fed|fomc|inflation|cpi|rate|treasury|yield|central bank|ecb|boj/.test(lower)) return 'MACRO_POLICY';
  if (/tariff|sanction|china|taiwan|war|missile|opec|strait|geopolit/.test(lower)) return 'GEOPOLITICAL';
  if (/antitrust|sec|doj|ftc|regulator|lawsuit|subpoena|court/.test(lower)) return 'REGULATORY';
  if (/ai|chip|semiconductor|cloud|gpu|software|nvda|apple|microsoft/.test(lower)) return 'SECTOR_TECH';
  if (/oil|crude|gold|gas|energy|commodity/.test(lower)) return 'COMMODITIES';
  return 'MARKET_FLOW';
}

/**
 * Deterministic time-series + headline trend analysis fallback when Gemini is unavailable or rate-limited.
 */
export function computeDeterministicArticleTrend(params: {
  title: string;
  summary?: string;
  features?: TimeSeriesFeatures | null;
}): ArticleTrendAnalysis {
  const combined = `${params.title} ${params.summary || ''}`.toLowerCase();

  let pos = 0;
  let neg = 0;
  for (const w of BULLISH_WORDS) {
    if (combined.includes(w)) pos++;
  }
  for (const w of BEARISH_WORDS) {
    if (combined.includes(w)) neg++;
  }

  let headlineSentiment: HeadlineSentiment = 'NEUTRAL';
  if (pos > neg) headlineSentiment = 'BULLISH';
  else if (neg > pos) headlineSentiment = 'BEARISH';

  const features = params.features ?? null;
  const catalystType = detectCatalystType(combined);

  let marketTrend: MarketTrend = 'SIDEWAYS';
  if (features) {
    if (features.maDirection === 'UPTREND' && features.recentReturnPct >= 0) {
      marketTrend = 'BULLISH';
    } else if (features.maDirection === 'DOWNTREND' && features.recentReturnPct <= 0) {
      marketTrend = 'BEARISH';
    } else if (features.priceVsSma20Pct > 1.2) {
      marketTrend = 'BULLISH';
    } else if (features.priceVsSma20Pct < -1.2) {
      marketTrend = 'BEARISH';
    }
  } else {
    marketTrend =
      headlineSentiment === 'BULLISH'
        ? 'BULLISH'
        : headlineSentiment === 'BEARISH'
        ? 'BEARISH'
        : 'SIDEWAYS';
  }

  let timeSeriesAlignment: TimeSeriesAlignment = 'NEUTRAL';
  if (headlineSentiment !== 'NEUTRAL' && marketTrend !== 'SIDEWAYS') {
    timeSeriesAlignment =
      (headlineSentiment === 'BULLISH' && marketTrend === 'BULLISH') ||
      (headlineSentiment === 'BEARISH' && marketTrend === 'BEARISH')
        ? 'ALIGNED'
        : 'DIVERGENT';
  }

  const baseVol = features
    ? Math.round(Math.min(96, Math.max(22, 30 + features.realizedVolatilityPct * 4.5)))
    : 55;
  const volatilityScore = Math.min(98, baseVol + (pos + neg) * 4);

  let confidence = 64;
  if (timeSeriesAlignment === 'ALIGNED') confidence = 82;
  else if (timeSeriesAlignment === 'DIVERGENT') confidence = 71;
  else if (!features) confidence = 58;

  const rationale = features
    ? `${features.symbol} trades at $${features.latestClose.toFixed(2)} (${
        features.recentReturnPct >= 0 ? '+' : ''
      }${features.recentReturnPct.toFixed(2)}% window, ${
        features.priceVsSma20Pct >= 0 ? '+' : ''
      }${features.priceVsSma20Pct.toFixed(2)}% vs SMA20) in a ${
        features.volatilityRegime
      } vol regime (${features.realizedVolatilityPct.toFixed(
        1
      )}% RVOL); headline sentiment is ${headlineSentiment} (${timeSeriesAlignment}).`
    : `Headline carries ${headlineSentiment.toLowerCase()} ${catalystType.toLowerCase().replace('_', ' ')} tone; historical candle series unavailable for alignment confirmation.`;

  return {
    headlineSentiment,
    catalystType,
    marketTrend,
    timeSeriesAlignment,
    confidence,
    volatilityScore,
    rationale,
    analysisSource: 'TIME_SERIES_FALLBACK',
    model: 'deterministic-timeseries-v1',
    analyzedAt: new Date().toISOString(),
    features,
  };
}
