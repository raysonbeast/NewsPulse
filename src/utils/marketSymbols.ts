/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Timeframe = '1D' | '5D' | '1M' | '6M' | '1Y' | '5Y';

export const YAHOO_SYMBOL_MAP: Record<string, string> = {
  '6758': '6758.T',
  '7203': '7203.T',
  '9988': '9988.HK',
  'BTC/USD': 'BTC-USD',
  BTC: 'BTC-USD',
  ETH: 'ETH-USD',
  'CL.1': 'CL=F',
  'GC.1': 'GC=F',
  DXY: 'DX-Y.NYB',
  'EUR/USD': 'EURUSD=X',
  'USD/JPY': 'USDJPY=X',
  'GBP/USD': 'GBPUSD=X',
  'USD/CNY': 'USDCNY=X',
  'AUD/USD': 'AUDUSD=X',
  'USD/CHF': 'USDCHF=X',
};

export function mapToYahooSymbol(symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  if (YAHOO_SYMBOL_MAP[upper]) {
    return YAHOO_SYMBOL_MAP[upper];
  }
  // Map US share-class dot notation (e.g., BRK.B -> BRK-B, BF.B -> BF-B) for Yahoo Finance
  if (/^[A-Z]{1,5}\.[A-C]$/.test(upper)) {
    return upper.replace('.', '-');
  }
  return upper;
}

export function getYahooRangeAndInterval(timeframe: Timeframe): {
  range: string;
  interval: string;
} {
  switch (timeframe) {
    case '1D':
      return { range: '1d', interval: '5m' };
    case '5D':
      return { range: '5d', interval: '30m' };
    case '1M':
      return { range: '1mo', interval: '1d' };
    case '6M':
      return { range: '6mo', interval: '1d' };
    case '1Y':
      return { range: '1y', interval: '1wk' };
    case '5Y':
      return { range: '5y', interval: '1mo' };
    default:
      return { range: '1mo', interval: '1d' };
  }
}

export function formatCompactVolume(vol: number | undefined | null): string {
  if (typeof vol !== 'number' || !Number.isFinite(vol) || vol <= 0) return 'N/A';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(1)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return String(Math.round(vol));
}
