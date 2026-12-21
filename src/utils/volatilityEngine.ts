/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArticleTrendAnalysis } from './timeSeriesEngine';
import { EntityMatchSource, resolveEntitiesForArticle } from './entityResolver';

export type MarketImpact = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type TradeAction = 'STRONG BUY' | 'BUY' | 'HOLD' | 'SHORT' | 'STRONG SHORT';

export interface AffectedEntity {
  symbol: string;
  yahooSymbol?: string;
  name: string;
  sector: string;
  exchange: 'NYSE' | 'NASDAQ' | 'S&P 500' | 'TYO' | 'HKEX' | 'EURONEXT' | 'CRYPTO' | 'FOREX';
  action: TradeAction;
  confidence: number; // 0-100%
  targetPriceDelta: number; // e.g. +4.5% or -8.2%
  currentPrice: number | null;
  rationale: string;
  isExternal?: boolean;
  isMacroBenchmark?: boolean;
  matchSource?: EntityMatchSource | 'MANUAL';
}

export interface NewsItem {
  id: string;
  headline: string;
  summary: string;
  source: string;
  timestamp: string;
  pubDate?: string;
  minutesAgo: number;
  urgency: 'BREAKING' | 'URGENT' | 'STANDARD';
  impact: MarketImpact;
  impactScore: number; // 0 - 100
  volatilityScore: number; // 0 - 100 (Predicted Volatility Index)
  primarySector: string;
  affectedTickers: AffectedEntity[];
  primaryAction: TradeAction;
  targetSymbol: string;
  isMacroFallback?: boolean;
  region: 'GLOBAL' | 'US' | 'ASIA' | 'EUROPE' | 'MIDDLE_EAST' | 'LATAM';
  countryCode?: string;
  sentimentScore: number; // -1.0 to +1.0
  vixCorrelation: number; // -1.0 to +1.0
  liquidityImpact: 'VERY_HIGH' | 'HIGH' | 'MODERATE' | 'LOW';
  recommendedHorizon: 'Intraday (0-4h)' | '1-2 Days' | 'Swing (1-2 Weeks)' | 'Macro (1M+)';
  stopLossPct: number;
  url?: string;
  guid?: string;
  feedProvider?: 'YAHOO_FINANCE_RSS' | 'CNBC_RSS' | 'FT_RSS' | 'WSJ_RSS' | 'MANUAL_INJECTION';
  feedCategory?: string;
  isPaywalled?: boolean;
  trendAnalysis?: ArticleTrendAnalysis;
}

export interface AlgorithmicAnalysisResult {
  impact: MarketImpact;
  impactScore: number;
  volatilityScore: number;
  sentimentScore: number;
  primaryAction: TradeAction;
  primarySector: string;
  targetSymbol: string;
  isMacroFallback: boolean;
  rationale: string;
  affectedTickers: AffectedEntity[];
  stopLossPct: number;
  targetPriceDelta: number;
}

// Keyword sentiment & volatility dictionaries (strictly for scoring — never used to substitute proxy tickers)
const HIGH_VOLATILITY_KEYWORDS = [
  'tariff', 'tariffs', 'sanction', 'sanctions', 'war', 'missile', 'ban', 'blockade', 'default', 'embargo',
  'antitrust', 'subpoena', 'hacked', 'breach', 'investigation', 'downgrade',
  'rate hike', 'emergency cut', 'liquidation', 'seizure', 'halted', 'insolvency',
  'misses estimates', 'slashes guidance', 'black swan', 'recession', 'escalation',
  'breakthrough', 'approval', 'record profits', 'megadeal', 'merger', 'acquisition',
  'ai', 'surge', 'chip', 'shortage', 'opec', 'crisis', 'national security', 'curb', 'curbs'
];

const NEGATIVE_TRIGGERS = [
  'tariff', 'tariffs', 'sanction', 'sanctions', 'blockade', 'embargo', 'curb', 'curbs',
  'plunge', 'slump', 'sink', 'drop', 'fall', 'investigation', 'probe', 'subpoena',
  'ban', 'fine', 'penalty', 'downgrade', 'misses', 'slashes', 'halts', 'restrictions',
  'warning', 'risk', 'crisis', 'breach', 'boycott', 'short', 'bearish', 'recession', 'default'
];

const POSITIVE_TRIGGERS = [
  'surge', 'jump', 'rally', 'record', 'beat', 'beats', 'boost', 'upgrade', 'expansion',
  'approval', 'acquisition', 'buyback', 'partnership', 'breakthrough', 'patent',
  'bullish', 'dividend hike', 'outperform', 'exceeds', 'massive upgrade'
];

function hasKeyword(text: string, kw: string): boolean {
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(text);
}

/**
 * Pure algorithmic news volatility analyzer backed by the unified entity resolver.
 */
export function analyzeMarketHeadline(headline: string, summary: string = ''): AlgorithmicAnalysisResult {
  const text = `${headline} ${summary}`.toLowerCase();

  // 1. Calculate Keyword Intensity using word boundaries
  let volatilityScore = 50; // baseline volatility
  for (const kw of HIGH_VOLATILITY_KEYWORDS) {
    if (hasKeyword(text, kw)) {
      volatilityScore += 8;
    }
  }

  // 2. Sentiment Calculation using word boundaries
  let positiveHits = 0;
  let negativeHits = 0;

  for (const word of POSITIVE_TRIGGERS) {
    if (hasKeyword(text, word)) positiveHits++;
  }
  for (const word of NEGATIVE_TRIGGERS) {
    if (hasKeyword(text, word)) negativeHits++;
  }

  let sentimentScore = 0;
  if (positiveHits + negativeHits > 0) {
    sentimentScore = (positiveHits - negativeHits) / (positiveHits + negativeHits);
  } else {
    sentimentScore = -0.05;
  }

  // Cap scores
  volatilityScore = Math.min(99, Math.max(15, volatilityScore));
  const impactScore = Math.min(99, Math.max(20, Math.round(volatilityScore * 0.9 + Math.abs(sentimentScore) * 18)));

  // Categorize Impact
  let impact: MarketImpact = 'LOW';
  if (impactScore >= 80) impact = 'CRITICAL';
  else if (impactScore >= 65) impact = 'HIGH';
  else if (impactScore >= 45) impact = 'MEDIUM';

  // 3. Resolve Entities strictly from headline & summary (zero proxy substitution)
  const resolution = resolveEntitiesForArticle(headline, summary);
  const matchedSector = resolution.primarySector;
  const primarySymbol = resolution.primary.symbol;

  // 4. Determine Trade Action (BUY, STRONG BUY, SHORT, STRONG SHORT, HOLD)
  let primaryAction: TradeAction = 'HOLD';
  let targetDelta = 0;
  let stopLoss = 2.5;

  if (sentimentScore <= -0.5 && impactScore >= 65) {
    primaryAction = 'STRONG SHORT';
    targetDelta = -8.5 - (impactScore - 65) * 0.15;
    stopLoss = 3.2;
  } else if (sentimentScore < -0.1) {
    primaryAction = 'SHORT';
    targetDelta = -4.2 - (impactScore - 45) * 0.1;
    stopLoss = 2.8;
  } else if (sentimentScore >= 0.5 && impactScore >= 65) {
    primaryAction = 'STRONG BUY';
    targetDelta = 7.8 + (impactScore - 65) * 0.15;
    stopLoss = 3.0;
  } else if (sentimentScore > 0.1) {
    primaryAction = 'BUY';
    targetDelta = 4.0 + (impactScore - 45) * 0.08;
    stopLoss = 2.2;
  } else {
    primaryAction = 'HOLD';
    targetDelta = 0.5;
    stopLoss = 1.8;
  }

  // 5. Build Affected Entities strictly from resolved mentions (or macro benchmarks when no company is named)
  const affectedTickers: AffectedEntity[] = resolution.entities.map((entity, index) => {
    const isFirst = index === 0;
    const action: TradeAction = isFirst
      ? primaryAction
      : sentimentScore > 0.1
      ? 'BUY'
      : sentimentScore < -0.1
      ? 'SHORT'
      : 'HOLD';
    const factor = Math.max(0.4, 1 - index * 0.18);
    return {
      symbol: entity.symbol,
      yahooSymbol: entity.yahooSymbol,
      name: entity.name,
      sector: entity.sector || matchedSector,
      exchange: entity.exchange,
      action,
      confidence: Math.round(Math.min(96, Math.max(55, impactScore - index * 6 + Math.abs(sentimentScore) * 20))),
      targetPriceDelta: Number((targetDelta * factor).toFixed(2)),
      currentPrice: null,
      rationale: `${action} signal generated for ${entity.symbol} (${entity.name}) based on ${matchedSector} volatility index of ${volatilityScore} and sentiment skew (${sentimentScore.toFixed(2)}).`,
      isExternal: entity.isExternal,
      isMacroBenchmark: entity.isMacroBenchmark,
      matchSource: entity.matchSource,
    };
  });

  return {
    impact,
    impactScore,
    volatilityScore,
    sentimentScore: Number(sentimentScore.toFixed(2)),
    primaryAction,
    primarySector: matchedSector,
    targetSymbol: primarySymbol,
    isMacroFallback: resolution.isMacroFallback,
    rationale: `${
      resolution.isMacroFallback
        ? `Macro/index benchmark (${primarySymbol})`
        : `${resolution.primary.name} (${primarySymbol})`
    }: ${impact} impact event for ${matchedSector}. Sentiment skew: ${
      sentimentScore > 0 ? '+' : ''
    }${sentimentScore.toFixed(2)}. Projected volatility: ${volatilityScore}%. Recommending ${primaryAction} for ${primarySymbol} with ${
      targetDelta > 0 ? '+' : ''
    }${targetDelta.toFixed(1)}% target.`,
    affectedTickers,
    stopLossPct: stopLoss,
    targetPriceDelta: Number(targetDelta.toFixed(2)),
  };
}
