/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StockTicker } from '../data/marketData';
import {
  CanonicalSector,
  MARKET_UNIVERSE,
  MARKET_UNIVERSE_BY_SYMBOL,
  UniverseSymbolMeta,
} from '../data/marketUniverse';
import { resolveStockTicker } from './symbolUniverse';
import { StochasticSignalModelResult } from './stochasticSignalEngine';

export type SectorBucketId =
  | 'TECH_SEMI'
  | 'ENERGY_COMMODITIES'
  | 'AUTOS_EV'
  | 'FINANCIALS'
  | 'INDUSTRIALS_DEFENSE'
  | 'CONSUMER_RETAIL'
  | 'HEALTHCARE'
  | 'GLOBAL_MACRO';

export interface SectorDefinition {
  id: SectorBucketId;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
  benchmarkSymbols: string[];
}

export const SECTOR_DEFINITIONS: SectorDefinition[] = [
  {
    id: 'TECH_SEMI',
    label: 'Technology & Semiconductors',
    shortLabel: 'TECH / SEMI',
    description: 'AI accelerators, cloud infrastructure, foundries & software leaders',
    accentHex: '#38bdf8',
    benchmarkSymbols: ['NVDA', 'AAPL', 'MSFT', 'TSM', 'ASML'],
  },
  {
    id: 'ENERGY_COMMODITIES',
    label: 'Energy & Commodities',
    shortLabel: 'ENERGY / CMDTY',
    description: 'Integrated oil & gas, crude benchmarks & precious metals',
    accentHex: '#f59e0b',
    benchmarkSymbols: ['XOM', 'CVX', 'CL.1', 'GC.1'],
  },
  {
    id: 'AUTOS_EV',
    label: 'Automobiles & EVs',
    shortLabel: 'AUTOS / EV',
    description: 'Electric mobility, robotics & global automotive manufacturers',
    accentHex: '#a78bfa',
    benchmarkSymbols: ['TSLA', '7203', 'F', 'GM'],
  },
  {
    id: 'FINANCIALS',
    label: 'Financials & Banking',
    shortLabel: 'FINANCIALS',
    description: 'Money-center banks, investment banking & capital markets',
    accentHex: '#22c55e',
    benchmarkSymbols: ['JPM', 'GS', 'BAC', 'C'],
  },
  {
    id: 'INDUSTRIALS_DEFENSE',
    label: 'Industrials & Defense',
    shortLabel: 'INDUST / DEF',
    description: 'Aerospace primes, defense systems & industrial machinery',
    accentHex: '#fb923c',
    benchmarkSymbols: ['LMT', 'RTX', 'CAT', 'BA'],
  },
  {
    id: 'CONSUMER_RETAIL',
    label: 'Consumer & Retail',
    shortLabel: 'CONSUMER',
    description: 'E-commerce, mass retail, staples & consumer platforms',
    accentHex: '#f472b6',
    benchmarkSymbols: ['9988', 'AMZN', 'WMT', 'COST'],
  },
  {
    id: 'HEALTHCARE',
    label: 'Healthcare',
    shortLabel: 'HEALTHCARE',
    description: 'Pharmaceuticals, managed care & clinical innovation leaders',
    accentHex: '#34d399',
    benchmarkSymbols: ['LLY', 'UNH', 'JNJ', 'PFE'],
  },
  {
    id: 'GLOBAL_MACRO',
    label: 'Global / Macro',
    shortLabel: 'GLOBAL / MACRO',
    description: 'Major equity indices, Treasuries & macro liquidity assets',
    accentHex: '#ffb000',
    benchmarkSymbols: ['BTC/USD', 'SPY', 'QQQ', 'TLT'],
  },
];

const EXPLICIT_SYMBOL_BUCKET: Record<string, SectorBucketId> = {
  NVDA: 'TECH_SEMI',
  AAPL: 'TECH_SEMI',
  MSFT: 'TECH_SEMI',
  TSM: 'TECH_SEMI',
  ASML: 'TECH_SEMI',
  AMD: 'TECH_SEMI',
  AVGO: 'TECH_SEMI',
  INTC: 'TECH_SEMI',
  MU: 'TECH_SEMI',
  GOOGL: 'TECH_SEMI',
  META: 'TECH_SEMI',
  '6758': 'TECH_SEMI',
  XOM: 'ENERGY_COMMODITIES',
  CVX: 'ENERGY_COMMODITIES',
  OXY: 'ENERGY_COMMODITIES',
  'CL.1': 'ENERGY_COMMODITIES',
  'GC.1': 'ENERGY_COMMODITIES',
  TSLA: 'AUTOS_EV',
  '7203': 'AUTOS_EV',
  F: 'AUTOS_EV',
  GM: 'AUTOS_EV',
  RIVN: 'AUTOS_EV',
  NIO: 'AUTOS_EV',
  JPM: 'FINANCIALS',
  GS: 'FINANCIALS',
  BAC: 'FINANCIALS',
  MS: 'FINANCIALS',
  C: 'FINANCIALS',
  WFC: 'FINANCIALS',
  BLK: 'FINANCIALS',
  V: 'FINANCIALS',
  MA: 'FINANCIALS',
  LMT: 'INDUSTRIALS_DEFENSE',
  RTX: 'INDUSTRIALS_DEFENSE',
  NOC: 'INDUSTRIALS_DEFENSE',
  GD: 'INDUSTRIALS_DEFENSE',
  BA: 'INDUSTRIALS_DEFENSE',
  CAT: 'INDUSTRIALS_DEFENSE',
  DE: 'INDUSTRIALS_DEFENSE',
  GE: 'INDUSTRIALS_DEFENSE',
  HON: 'INDUSTRIALS_DEFENSE',
  UPS: 'INDUSTRIALS_DEFENSE',
  FDX: 'INDUSTRIALS_DEFENSE',
  DAL: 'INDUSTRIALS_DEFENSE',
  '9988': 'CONSUMER_RETAIL',
  AMZN: 'CONSUMER_RETAIL',
  WMT: 'CONSUMER_RETAIL',
  COST: 'CONSUMER_RETAIL',
  TGT: 'CONSUMER_RETAIL',
  HD: 'CONSUMER_RETAIL',
  LOW: 'CONSUMER_RETAIL',
  NKE: 'CONSUMER_RETAIL',
  MCD: 'CONSUMER_RETAIL',
  SBUX: 'CONSUMER_RETAIL',
  BABA: 'CONSUMER_RETAIL',
  LLY: 'HEALTHCARE',
  UNH: 'HEALTHCARE',
  JNJ: 'HEALTHCARE',
  PFE: 'HEALTHCARE',
  MRK: 'HEALTHCARE',
  ABBV: 'HEALTHCARE',
  TMO: 'HEALTHCARE',
  CVS: 'HEALTHCARE',
  IBB: 'HEALTHCARE',
  VRTX: 'HEALTHCARE',
  REGN: 'HEALTHCARE',
  'BTC/USD': 'GLOBAL_MACRO',
  BTC: 'GLOBAL_MACRO',
  ETH: 'GLOBAL_MACRO',
  SPY: 'GLOBAL_MACRO',
  QQQ: 'GLOBAL_MACRO',
  DIA: 'GLOBAL_MACRO',
  TLT: 'GLOBAL_MACRO',
  IWM: 'GLOBAL_MACRO',
  FXI: 'GLOBAL_MACRO',
  EWJ: 'GLOBAL_MACRO',
  'USD/JPY': 'GLOBAL_MACRO',
  'EUR/USD': 'GLOBAL_MACRO',
};

const CANONICAL_LABEL_TO_BUCKET: Record<CanonicalSector, SectorBucketId> = {
  'Technology & Semiconductors': 'TECH_SEMI',
  'Energy & Commodities': 'ENERGY_COMMODITIES',
  'Automobiles & EVs': 'AUTOS_EV',
  'Financials & Banking': 'FINANCIALS',
  'Industrials & Defense': 'INDUSTRIALS_DEFENSE',
  'Consumer & Retail': 'CONSUMER_RETAIL',
  Healthcare: 'HEALTHCARE',
  'Global / Macro': 'GLOBAL_MACRO',
};

/**
 * Maps any free-text news or equity sector label into one of the 8 canonical NewsPulse sectors.
 */
export function canonicalSectorBucket(sectorText: string, symbol?: string): SectorBucketId {
  if (sectorText && sectorText in CANONICAL_LABEL_TO_BUCKET) {
    return CANONICAL_LABEL_TO_BUCKET[sectorText as CanonicalSector];
  }

  if (symbol) {
    const upper = symbol.trim().toUpperCase();
    const mapped = EXPLICIT_SYMBOL_BUCKET[upper];
    if (mapped) return mapped;
    const meta = MARKET_UNIVERSE_BY_SYMBOL[upper];
    if (meta?.sector && meta.sector in CANONICAL_LABEL_TO_BUCKET) {
      return CANONICAL_LABEL_TO_BUCKET[meta.sector];
    }
  }

  const s = (sectorText || '').toLowerCase();
  if (/auto|vehicle|\bev\b|robotaxi|clean tech/.test(s)) return 'AUTOS_EV';
  if (/health|pharma|biotech|medical|managed care|hospital/.test(s)) return 'HEALTHCARE';
  if (/energy|oil|crude|gas|lng|commodity|commodities|precious metal|gold|materials|mining/.test(s)) {
    return 'ENERGY_COMMODITIES';
  }
  if (/defense|aerospace|industrial|machinery|manufacturing|logistics|airline|aviation/.test(s)) {
    return 'INDUSTRIALS_DEFENSE';
  }
  if (/financ|bank|credit|insurance|capital market/.test(s)) return 'FINANCIALS';
  if (/retail|consumer discretionary|consumer staples|e-commerce|housing|staples/.test(s)) {
    return 'CONSUMER_RETAIL';
  }
  if (/semiconductor|chip|ai|artificial intelligence|cloud|software|technology|tech|lithography|information tech|gaming/.test(s)) {
    return 'TECH_SEMI';
  }
  return 'GLOBAL_MACRO';
}

export function getSectorDefinition(bucketId: SectorBucketId): SectorDefinition {
  return SECTOR_DEFINITIONS.find((d) => d.id === bucketId) ?? SECTOR_DEFINITIONS[SECTOR_DEFINITIONS.length - 1];
}

export interface SectorGroup {
  definition: SectorDefinition;
  stocks: StockTicker[];
  quotedCount: number;
  avgChangePct: number | null;
  topMover: StockTicker | null;
  bullishCount: number;
  holdCount: number;
  bearishCount: number;
}

/**
 * Collects all symbols that belong to the Sectors view (market tape, watchlist, benchmarks, and optionally all 561 universe symbols).
 */
export function collectSectorViewSymbols(
  tapeSymbols: string[],
  watchlistSymbols: string[] = [],
  includeBenchmarks = true,
  includeAllUniverse = false
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const clean = (raw || '').trim().toUpperCase();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };

  for (const s of tapeSymbols) push(s);
  for (const s of watchlistSymbols) push(s);
  if (includeBenchmarks) {
    for (const def of SECTOR_DEFINITIONS) {
      for (const s of def.benchmarkSymbols) push(s);
    }
  }
  if (includeAllUniverse) {
    for (const entry of MARKET_UNIVERSE) {
      push(entry.symbol);
    }
  }
  return out;
}

/**
 * Groups equities into the 8 NewsPulse sectors with summary metrics
 * (average % change, top mover, signal breakdown across the FULL sector ticker set).
 */
export function groupStocksIntoSectors(params: {
  tapeStocks: StockTicker[];
  watchlistSymbols?: string[];
  quotesBySymbol?: Record<string, StockTicker>;
  universeBySymbol?: Record<string, UniverseSymbolMeta>;
  includeBenchmarks?: boolean;
  includeAllUniverse?: boolean;
  signalModels?: Record<string, StochasticSignalModelResult>;
}): SectorGroup[] {
  const {
    tapeStocks,
    watchlistSymbols = [],
    quotesBySymbol = {},
    universeBySymbol = MARKET_UNIVERSE_BY_SYMBOL,
    includeBenchmarks = true,
    includeAllUniverse = false,
    signalModels,
  } = params;

  const symbols = collectSectorViewSymbols(
    tapeStocks.map((s) => s.symbol),
    watchlistSymbols,
    includeBenchmarks,
    includeAllUniverse
  );

  const buckets = new Map<SectorBucketId, StockTicker[]>();
  for (const def of SECTOR_DEFINITIONS) {
    buckets.set(def.id, []);
  }

  for (const sym of symbols) {
    const baseTicker = resolveStockTicker(sym, tapeStocks, quotesBySymbol, universeBySymbol);
    const meta = universeBySymbol[baseTicker.symbol.toUpperCase()];
    const model = signalModels?.[baseTicker.symbol.toUpperCase()];
    const ticker: StockTicker = model
      ? {
          ...baseTicker,
          sector: meta?.sector ?? baseTicker.sector,
          algoSignal: model.signal,
          signalConfidence: model.confidence,
        }
      : meta?.sector
      ? {
          ...baseTicker,
          sector: meta.sector,
        }
      : baseTicker;

    // Prioritize canonical universe sector assignment so Sectors view matches Market Securities Watch 1:1
    const bucketId = meta?.sector
      ? CANONICAL_LABEL_TO_BUCKET[meta.sector]
      : canonicalSectorBucket(ticker.sector, ticker.symbol);
    buckets.get(bucketId)!.push(ticker);
  }

  return SECTOR_DEFINITIONS.map((definition) => {
    const list = buckets.get(definition.id) ?? [];
    const quoted = list.filter((s) => Boolean(s.hasRealQuote && s.price > 0));
    const avgChangePct =
      quoted.length > 0
        ? Number((quoted.reduce((sum, s) => sum + s.changePct, 0) / quoted.length).toFixed(2))
        : null;

    let topMover: StockTicker | null = null;
    for (const item of quoted) {
      if (!topMover || Math.abs(item.changePct) > Math.abs(topMover.changePct)) {
        topMover = item;
      }
    }

    let bullishCount = 0;
    let holdCount = 0;
    let bearishCount = 0;
    for (const s of list) {
      if (s.algoSignal.includes('BUY')) bullishCount++;
      else if (s.algoSignal.includes('SHORT')) bearishCount++;
      else holdCount++;
    }

    return {
      definition,
      stocks: list,
      quotedCount: quoted.length,
      avgChangePct,
      topMover,
      bullishCount,
      holdCount,
      bearishCount,
    };
  });
}
