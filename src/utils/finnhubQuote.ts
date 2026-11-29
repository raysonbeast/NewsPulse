/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TradeAction } from './volatilityEngine';

/**
 * Polling interval for live Finnhub stock quote fetching (30 seconds).
 */
export const FINNHUB_POLL_INTERVAL_MS = 30_000;

/**
 * Raw JSON payload returned by Finnhub's /api/v1/quote endpoint:
 * https://finnhub.io/docs/api/quote
 */
export interface FinnhubQuote {
  /** Current price */
  c: number;
  /** Change */
  d: number | null;
  /** Percent change */
  dp: number | null;
  /** High price of the day */
  h: number;
  /** Low price of the day */
  l: number;
  /** Open price of the day */
  o: number;
  /** Previous close price */
  pc: number;
  /** UNIX timestamp of the quote */
  t: number;
}

export interface GeminiFinnhubAnalysis {
  action: TradeAction;
  confidence: number;
  volatilityScore: number;
  targetPriceDeltaPct: number;
  supportLevel: number;
  resistanceLevel: number;
  intradayRegime: 'BREAKOUT' | 'MEAN_REVERSION' | 'DISTRIBUTION' | 'ACCUMULATION' | 'CONSOLIDATION';
  thesis: string;
}

const SYMBOL_ALLOWLIST_REGEX = /^[A-Z0-9.:_/-]{1,20}$/;

/**
 * Validates and normalizes a ticker symbol to prevent injection or malformed upstream calls.
 */
export function validateSymbol(rawSymbol: string): string {
  const normalized = rawSymbol.trim().toUpperCase();
  if (!SYMBOL_ALLOWLIST_REGEX.test(normalized) || normalized.includes('..') || normalized.startsWith('/')) {
    throw new Error(`Invalid ticker symbol format: "${rawSymbol}"`);
  }
  return normalized;
}

/**
 * Maps NewsPulse display tickers to Finnhub-compatible quote symbols.
 */
export function mapToFinnhubSymbol(symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  const mapping: Record<string, string> = {
    '6758': '6758.T',
    '7203': '7203.T',
    '9988': 'BABA',
    'BTC/USD': 'BINANCE:BTCUSDT',
    'CL.1': 'USO',
    'GC.1': 'GLD',
  };
  return mapping[upper] ?? validateSymbol(upper);
}

/**
 * Builds the Finnhub /api/v1/quote URL for server-side fetching.
 */
export function buildFinnhubQuoteUrl(symbol: string, apiKey: string): string {
  const safeSymbol = validateSymbol(symbol);
  const url = new URL('https://finnhub.io/api/v1/quote');
  url.searchParams.set('symbol', safeSymbol);
  url.searchParams.set('token', apiKey);
  return url.toString();
}

/**
 * Type guard validating that a parsed JSON body matches a live Finnhub quote response.
 */
export function isValidFinnhubQuote(payload: unknown): payload is FinnhubQuote {
  if (!payload || typeof payload !== 'object') return false;
  const q = payload as Record<string, unknown>;
  return (
    typeof q.c === 'number' &&
    Number.isFinite(q.c) &&
    q.c > 0 &&
    typeof q.h === 'number' &&
    Number.isFinite(q.h) &&
    typeof q.l === 'number' &&
    Number.isFinite(q.l) &&
    typeof q.o === 'number' &&
    Number.isFinite(q.o) &&
    typeof q.pc === 'number' &&
    Number.isFinite(q.pc) &&
    typeof q.t === 'number' &&
    Number.isFinite(q.t)
  );
}

/**
 * Constructs the Gemini prompt by embedding the raw returned Finnhub quote JSON directly.
 */
export function buildGeminiFinnhubPrompt(symbol: string, finnhubQuoteJson: FinnhubQuote): string {
  const safeSymbol = validateSymbol(symbol);
  const rawJson = JSON.stringify(finnhubQuoteJson, null, 2);

  return `You are a Bloomberg-grade quantitative equity strategist inside NewsPulse.
Analyze the live Finnhub stock quote JSON returned for ticker "${safeSymbol}" below and produce an actionable trading signal.

Live Finnhub Quote JSON (${safeSymbol}):
${rawJson}

Field legend:
- c: Current price
- d: Dollar change vs previous close
- dp: Percent change vs previous close
- h: Intraday high
- l: Intraday low
- o: Intraday open
- pc: Previous close
- t: Unix quote timestamp

Evaluate intraday range positioning ((c - l) / (h - l)), gap from previous close (o vs pc), momentum delta (d, dp), and implied volatility.
Return ONLY structured JSON matching the responseSchema.`;
}

/**
 * Deterministic intraday quantitative analysis fallback computed directly from the Finnhub quote
 * payload when Gemini API quota or transient availability limits are hit.
 */
export function computeDeterministicFinnhubAnalysis(
  symbol: string,
  quote: FinnhubQuote
): GeminiFinnhubAnalysis {
  const safeSymbol = validateSymbol(symbol);
  const rangeSpan = Math.max(0.0001, quote.h - quote.l);
  const rangePos = Math.max(0, Math.min(1, (quote.c - quote.l) / rangeSpan));
  const changePct =
    typeof quote.dp === 'number' && Number.isFinite(quote.dp)
      ? quote.dp
      : quote.pc > 0
      ? ((quote.c - quote.pc) / quote.pc) * 100
      : 0;
  const gapPct = quote.pc > 0 ? ((quote.o - quote.pc) / quote.pc) * 100 : 0;
  const intradayRangePct = quote.pc > 0 ? (rangeSpan / quote.pc) * 100 : 0;

  let action: TradeAction = 'HOLD';
  let intradayRegime: GeminiFinnhubAnalysis['intradayRegime'] = 'CONSOLIDATION';

  if (changePct >= 2.2 && rangePos >= 0.7) {
    action = 'STRONG BUY';
    intradayRegime = 'BREAKOUT';
  } else if (changePct >= 0.5 && rangePos >= 0.55) {
    action = 'BUY';
    intradayRegime = 'ACCUMULATION';
  } else if (changePct <= -2.2 && rangePos <= 0.3) {
    action = 'STRONG SHORT';
    intradayRegime = 'DISTRIBUTION';
  } else if (changePct <= -0.5 && rangePos <= 0.45) {
    action = 'SHORT';
    intradayRegime = 'DISTRIBUTION';
  } else if (Math.abs(gapPct) > 1.2 && ((gapPct > 0 && rangePos < 0.4) || (gapPct < 0 && rangePos > 0.6))) {
    intradayRegime = 'MEAN_REVERSION';
  }

  const volatilityScore = Math.round(
    Math.min(96, Math.max(18, 22 + intradayRangePct * 12 + Math.abs(changePct) * 6))
  );
  const confidence = Math.round(
    Math.min(92, Math.max(58, 64 + Math.abs(rangePos - 0.5) * 32 + Math.min(14, Math.abs(changePct) * 3)))
  );
  const targetPriceDeltaPct = Number(
    (changePct * 0.45 + (rangePos - 0.5) * 1.4).toFixed(2)
  );

  return {
    action,
    confidence,
    volatilityScore,
    targetPriceDeltaPct,
    supportLevel: Number(Math.min(quote.l, quote.pc).toFixed(2)),
    resistanceLevel: Number(Math.max(quote.h, quote.pc).toFixed(2)),
    intradayRegime,
    thesis: `${safeSymbol} trades at $${quote.c.toFixed(2)} (${
      changePct >= 0 ? '+' : ''
    }${changePct.toFixed(2)}% vs prev close $${quote.pc.toFixed(
      2
    )}), positioned at ${(rangePos * 100).toFixed(0)}% of the $${quote.l.toFixed(
      2
    )}–$${quote.h.toFixed(2)} intraday range with ${
      gapPct >= 0 ? '+' : ''
    }${gapPct.toFixed(2)}% open gap.`,
  };
}
