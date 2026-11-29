/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArticleTrendAnalysis } from './timeSeriesEngine';

export type MarketImpact = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type TradeAction = 'STRONG BUY' | 'BUY' | 'HOLD' | 'SHORT' | 'STRONG SHORT';

export interface AffectedEntity {
  symbol: string;
  name: string;
  sector: string;
  exchange: 'NYSE' | 'NASDAQ' | 'S&P 500' | 'TYO' | 'HKEX' | 'EURONEXT' | 'CRYPTO' | 'FOREX';
  action: TradeAction;
  confidence: number; // 0-100%
  targetPriceDelta: number; // e.g. +4.5% or -8.2%
  currentPrice: number | null;
  rationale: string;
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
  region: 'GLOBAL' | 'US' | 'ASIA' | 'EUROPE' | 'MIDDLE_EAST' | 'LATAM';
  countryCode?: string;
  sentimentScore: number; // -1.0 to +1.0
  vixCorrelation: number; // -1.0 to +1.0
  liquidityImpact: 'VERY_HIGH' | 'HIGH' | 'MODERATE' | 'LOW';
  recommendedHorizon: 'Intraday (0-4h)' | '1-2 Days' | 'Swing (1-2 Weeks)' | 'Macro (1M+)';
  stopLossPct: number;
  url?: string;
  guid?: string;
  feedProvider?: 'YAHOO_FINANCE_RSS' | 'MANUAL_INJECTION';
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
  rationale: string;
  affectedTickers: AffectedEntity[];
  stopLossPct: number;
  targetPriceDelta: number;
}

// Keyword sentiment & contagion dictionaries
const HIGH_VOLATILITY_KEYWORDS = [
  'tariff', 'tariffs', 'sanction', 'sanctions', 'war', 'missile', 'ban', 'blockade', 'default', 'embargo',
  'antitrust', 'subpoena', 'hacked', 'breach', 'investigation', 'downgrade',
  'rate hike', 'emergency cut', 'liquidation', 'seizure', 'halted', 'insolvency',
  'misses estimates', 'slashes guidance', 'black swan', 'recession', 'escalation',
  'breakthrough', 'approval', 'record profits', 'megadeal', 'merger', 'acquisition',
  'ai', 'surge', 'chip', 'shortage', 'opec', 'crisis', 'national security', 'curb', 'curbs'
];

const SECTOR_KEYWORDS: Record<string, { sector: string; symbols: string[] }> = {
  semiconductor: { sector: 'Technology - Semiconductors', symbols: ['NVDA', 'TSM', 'AMD', 'ASML', 'INTC'] },
  chip: { sector: 'Technology - Semiconductors', symbols: ['NVDA', 'TSM', 'AMD', 'ASML'] },
  ai: { sector: 'Artificial Intelligence & Cloud', symbols: ['NVDA', 'MSFT', 'GOOGL', 'META'] },
  cloud: { sector: 'Technology - Cloud Computing', symbols: ['MSFT', 'AMZN', 'GOOGL'] },
  opec: { sector: 'Energy - Crude Oil', symbols: ['XOM', 'CVX', 'OXY', 'SHEL'] },
  crude: { sector: 'Energy - Crude Oil', symbols: ['XOM', 'CVX', 'USO'] },
  oil: { sector: 'Energy - Crude Oil', symbols: ['XOM', 'CVX', 'OXY', 'BP'] },
  defense: { sector: 'Aerospace & Defense', symbols: ['LMT', 'RTX', 'NOC', 'GD'] },
  missile: { sector: 'Aerospace & Defense', symbols: ['LMT', 'NOC', 'RTX'] },
  military: { sector: 'Aerospace & Defense', symbols: ['LMT', 'NOC', 'RTX'] },
  bank: { sector: 'Financials - Banking', symbols: ['JPM', 'BAC', 'GS', 'MS'] },
  fed: { sector: 'Macro - Monetary Policy', symbols: ['SPY', 'QQQ', 'TLT', 'JPM'] },
  interest: { sector: 'Macro - Monetary Policy', symbols: ['TLT', 'SPY', 'KRE'] },
  rates: { sector: 'Macro - Monetary Policy', symbols: ['SPY', 'TLT', 'QQQ'] },
  auto: { sector: 'Consumer Discretionary - Automotive', symbols: ['TSLA', 'F', 'GM', 'TM'] },
  ev: { sector: 'Electric Vehicles & Clean Tech', symbols: ['TSLA', 'RIVN', 'NIO'] },
  retail: { sector: 'Consumer Discretionary', symbols: ['AMZN', 'WMT', 'TGT', 'COST'] },
  pharma: { sector: 'Healthcare - Pharmaceuticals', symbols: ['LLY', 'PFE', 'MRK', 'JNJ'] },
  biotech: { sector: 'Healthcare - Biotechnology', symbols: ['IBB', 'VRTX', 'REGN'] },
  crypto: { sector: 'Digital Assets & FinTech', symbols: ['BTC', 'ETH', 'COIN', 'MSTR'] },
  taiwan: { sector: 'Semiconductor Supply Chain', symbols: ['TSM', 'NVDA', 'AAPL', 'AMD'] },
  china: { sector: 'Greater China Tech & Trade', symbols: ['BABA', 'TCEHY', 'FXI', 'KWEB'] },
  japan: { sector: 'Asian Markets - Nikkei', symbols: ['7203', '6758', 'EWJ', 'USD/JPY'] }
};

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

const EXPLICIT_ENTITY_RULES: Array<{ pattern: RegExp; sector: string; symbols: string[] }> = [
  { pattern: /\b(tesla|tsla|robotaxi|spacex|cybertruck)\b/i, sector: 'Electric Vehicles & Clean Tech', symbols: ['TSLA', 'NVDA', 'RIVN', 'GM'] },
  { pattern: /\b(nvidia|nvda)\b/i, sector: 'Technology - Semiconductors', symbols: ['NVDA', 'TSM', 'AMD', 'ASML'] },
  { pattern: /\b(broadcom|avgo)\b/i, sector: 'Technology - Semiconductors', symbols: ['AVGO', 'NVDA', 'TSM', 'MRVL'] },
  { pattern: /\b(micron|mu)\b/i, sector: 'Technology - Semiconductors', symbols: ['MU', 'NVDA', 'AMD', 'WDC'] },
  { pattern: /\b(amd|advanced micro)\b/i, sector: 'Technology - Semiconductors', symbols: ['AMD', 'NVDA', 'TSM', 'INTC'] },
  { pattern: /\b(intel|intc)\b/i, sector: 'Technology - Semiconductors', symbols: ['INTC', 'AMD', 'NVDA', 'TSM'] },
  { pattern: /\b(apple|aapl|iphone)\b/i, sector: 'Technology - Consumer & Cloud', symbols: ['AAPL', 'MSFT', 'TSM', 'QCOM'] },
  { pattern: /\b(microsoft|msft|azure)\b/i, sector: 'Artificial Intelligence & Cloud', symbols: ['MSFT', 'NVDA', 'AMZN', 'GOOGL'] },
  { pattern: /\b(alphabet|google|googl|goog)\b/i, sector: 'Artificial Intelligence & Cloud', symbols: ['GOOGL', 'META', 'MSFT', 'AMZN'] },
  { pattern: /\b(meta|facebook|instagram)\b/i, sector: 'Artificial Intelligence & Cloud', symbols: ['META', 'GOOGL', 'AMZN', 'MSFT'] },
  { pattern: /\b(amazon|amzn|aws)\b/i, sector: 'Technology - Cloud Computing', symbols: ['AMZN', 'MSFT', 'GOOGL', 'WMT'] },
  { pattern: /\b(home depot|lowe'?s|mortgage)\b/i, sector: 'Consumer Discretionary & Housing', symbols: ['HD', 'LOW', 'SPY', 'TLT'] },
  { pattern: /\b(s&p\s*500|sp\s*500|spy|stock market|midterm|dow jones)\b/i, sector: 'Global Equities & Macro', symbols: ['SPY', 'QQQ', 'DIA', 'TLT'] },
  { pattern: /\b(jpmorgan|jpm|goldman sachs|bank of america|morgan stanley)\b/i, sector: 'Financials - Banking', symbols: ['JPM', 'GS', 'BAC', 'SPY'] },
  { pattern: /\b(bitcoin|btc|crypto|cryptocurrency|ethereum|coinbase)\b/i, sector: 'Digital Assets & FinTech', symbols: ['BTC/USD', 'COIN', 'MSTR', 'SPY'] },
  { pattern: /\b(exxon|chevron|opec|crude|oil|pipeline)\b/i, sector: 'Energy - Crude Oil', symbols: ['XOM', 'CVX', 'OXY', 'CL.1'] },
];

/**
 * Pure algorithmic news volatility analyzer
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

  // Determine Sector and Companies: check sector/defense/tariff rules and explicit entity rules
  let matchedSector = 'Global Equities & Macro';
  let candidateSymbols = ['SPY', 'QQQ', 'DIA'];
  let matched = false;

  // First check explicit company/index mentions so e.g. Tesla+AI resolves to TSLA, Broadcom to AVGO, etc.
  for (const rule of EXPLICIT_ENTITY_RULES) {
    if (rule.pattern.test(text)) {
      matchedSector = rule.sector;
      candidateSymbols = rule.symbols;
      matched = true;
      break;
    }
  }

  // Fallback to general sector keyword dictionary with word-boundary checks
  if (!matched) {
    for (const [kw, config] of Object.entries(SECTOR_KEYWORDS)) {
      if (hasKeyword(text, kw)) {
        matchedSector = config.sector;
        candidateSymbols = config.symbols;
        break;
      }
    }
  }

  // Determine Trade Action (BUY, STRONG BUY, SHORT, STRONG SHORT, HOLD)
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

  // Primary symbol
  const primarySymbol = candidateSymbols[0] || 'SPY';

  // Build affected entities
  const affectedTickers: AffectedEntity[] = candidateSymbols.map((sym, index) => {
    const isFirst = index === 0;
    const action = isFirst ? primaryAction : (sentimentScore > 0 ? 'BUY' : 'SHORT');
    const factor = 1 - index * 0.18;
    return {
      symbol: sym,
      name: getEntityName(sym),
      sector: matchedSector,
      exchange: getExchange(sym),
      action: action,
      confidence: Math.round(Math.min(96, Math.max(55, impactScore - index * 6 + Math.abs(sentimentScore) * 20))),
      targetPriceDelta: Number((targetDelta * factor).toFixed(2)),
      currentPrice: null,
      rationale: `${primaryAction} signal generated based on ${matchedSector} volatility index of ${volatilityScore} and negative/positive sentiment skew (${sentimentScore.toFixed(2)}).`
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
    rationale: `Algorithm identifies ${impact} impact event for ${matchedSector}. Sentiment skew: ${sentimentScore > 0 ? '+' : ''}${sentimentScore.toFixed(2)}. Projected beta volatility: ${volatilityScore}%. Recommending ${primaryAction} for ${primarySymbol} with ${targetDelta > 0 ? '+' : ''}${targetDelta.toFixed(1)}% target.`,
    affectedTickers,
    stopLossPct: stopLoss,
    targetPriceDelta: Number(targetDelta.toFixed(2))
  };
}

function getEntityName(sym: string): string {
  const map: Record<string, string> = {
    NVDA: 'NVIDIA Corporation',
    TSM: 'Taiwan Semiconductor Mfg.',
    AMD: 'Advanced Micro Devices',
    ASML: 'ASML Holding N.V.',
    INTC: 'Intel Corporation',
    MSFT: 'Microsoft Corporation',
    GOOGL: 'Alphabet Inc.',
    META: 'Meta Platforms Inc.',
    AMZN: 'Amazon.com Inc.',
    AAPL: 'Apple Inc.',
    TSLA: 'Tesla Inc.',
    XOM: 'Exxon Mobil Corp.',
    CVX: 'Chevron Corporation',
    OXY: 'Occidental Petroleum',
    LMT: 'Lockheed Martin',
    RTX: 'RTX Corporation',
    NOC: 'Northrop Grumman',
    JPM: 'JPMorgan Chase & Co.',
    BAC: 'Bank of America',
    GS: 'Goldman Sachs Group',
    SPY: 'SPDR S&P 500 ETF Trust',
    QQQ: 'Invesco QQQ Trust (NASDAQ 100)',
    TLT: 'iShares 20+ Year Treasury Bond ETF',
    DIA: 'SPDR Dow Jones Industrial Average ETF',
    AVGO: 'Broadcom Inc.',
    MU: 'Micron Technology Inc.',
    HD: 'Home Depot Inc.',
    LOW: "Lowe's Companies Inc.",
    COIN: 'Coinbase Global Inc.',
    MSTR: 'Strategy (MicroStrategy)',
    RIVN: 'Rivian Automotive Inc.',
    GM: 'General Motors Co.',
    'BTC/USD': 'Bitcoin (Spot)',
    BTC: 'Bitcoin (Spot)',
    ETH: 'Ethereum (Spot)',
    BABA: 'Alibaba Group Holding',
    TCEHY: 'Tencent Holdings'
  };
  return map[sym] || `${sym} Equity`;
}

function getExchange(sym: string): AffectedEntity['exchange'] {
  if (['NVDA', 'MSFT', 'GOOGL', 'META', 'AMZN', 'AAPL', 'TSLA', 'AMD', 'INTC', 'QQQ', 'AVGO', 'MU', 'COIN', 'MSTR', 'RIVN'].includes(sym)) return 'NASDAQ';
  if (['BTC', 'ETH', 'BTC/USD'].includes(sym)) return 'CRYPTO';
  if (sym.includes('/')) return 'FOREX';
  if (['TSM', 'ASML', 'BABA', 'TCEHY'].includes(sym)) return 'HKEX';
  return 'NYSE';
}
