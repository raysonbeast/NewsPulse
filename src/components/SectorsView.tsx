/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Layers,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  ArrowUpRight,
  Search,
  ChevronDown,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Activity,
  AlertTriangle,
  Database,
  X,
} from 'lucide-react';
import { StockTicker } from '../data/marketData';
import { NewsItem, TradeAction } from '../utils/volatilityEngine';
import {
  groupStocksIntoSectors,
  SectorBucketId,
  SectorGroup,
} from '../utils/sectorGrouping';
import {
  computeStochasticSignalForSymbol,
  filterTrailing14Days,
  HistoricalNewsSignalInput,
  HistoricalPricePoint,
  parseTimestampMs,
  SectorSortKey,
  SortDirection,
  sortSectorStocks,
  StochasticSignalModelResult,
} from '../utils/stochasticSignalEngine';

const DEFAULT_VISIBLE_ROWS = 15;

const SORT_OPTIONS: Array<{ key: SectorSortKey; label: string; defaultDir: SortDirection }> = [
  { key: 'changePct', label: '% Change', defaultDir: 'desc' },
  { key: 'price', label: 'Price', defaultDir: 'desc' },
  { key: 'signal', label: 'Signal', defaultDir: 'desc' },
  { key: 'ticker', label: 'Ticker', defaultDir: 'asc' },
  { key: 'exchange', label: 'Exchange', defaultDir: 'asc' },
];

export interface SectorsViewProps {
  tapeStocks: StockTicker[];
  watchlistSymbols: string[];
  quotesBySymbol: Record<string, StockTicker>;
  selectedSymbol: string;
  onSelectStock: (symbol: string) => void;
  onRefreshQuotes: () => void;
  onLoadSectorQuotes?: (sectorId: SectorBucketId, symbols: string[]) => void;
  isRefreshing?: boolean;
  batchProgressText?: string | null;
  liveNewsList?: NewsItem[];
  historyNewsSignals?: HistoricalNewsSignalInput[];
  historyPricePointsBySymbol?: Record<string, HistoricalPricePoint[]>;
  historyCutoffIso?: string | null;
}

function formatPrice(stock: StockTicker): string {
  if (!stock.hasRealQuote || stock.price <= 0) return 'N/A';
  if (stock.exchange === 'CRYPTO' || stock.price >= 1000) {
    return stock.price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return stock.price.toFixed(2);
}

function getSignalBadgeClass(action: TradeAction): string {
  if (action === 'STRONG BUY') {
    return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
  }
  if (action === 'BUY') {
    return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
  }
  if (action === 'STRONG SHORT') {
    return 'bg-rose-500/15 text-rose-300 border border-rose-500/30';
  }
  if (action === 'SHORT') {
    return 'bg-rose-500/10 text-rose-400 border border-rose-500/20';
  }
  return 'bg-white/[0.04] text-zinc-400 border border-white/[0.08]';
}

function getQuoteStatusDot(stock: StockTicker): { colorClass: string; label: string } {
  if (!stock.hasRealQuote || stock.price <= 0) {
    return { colorClass: 'bg-zinc-700', label: 'UNLOADED' };
  }
  if (stock.dataStatus === 'LIVE') {
    return { colorClass: 'bg-emerald-400', label: 'LIVE' };
  }
  return { colorClass: 'bg-amber-400', label: 'CACHED' };
}

export const SectorsView: React.FC<SectorsViewProps> = ({
  tapeStocks,
  watchlistSymbols,
  quotesBySymbol,
  selectedSymbol,
  onSelectStock,
  onRefreshQuotes,
  onLoadSectorQuotes,
  isRefreshing = false,
  batchProgressText = null,
  liveNewsList = [],
  historyNewsSignals = [],
  historyPricePointsBySymbol = {},
  historyCutoffIso = null,
}) => {
  const [activeBucket, setActiveBucket] = useState<'ALL' | SectorBucketId>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [globalSort, setGlobalSort] = useState<{ key: SectorSortKey; dir: SortDirection }>({
    key: 'changePct',
    dir: 'desc',
  });
  const [sectorSortOverrides, setSectorSortOverrides] = useState<
    Partial<Record<SectorBucketId, { key: SectorSortKey; dir: SortDirection }>>
  >({});

  const [collapsedSectors, setCollapsedSectors] = useState<Record<string, boolean>>({});
  const [expandedRowsSectors, setExpandedRowsSectors] = useState<Record<string, boolean>>({});
  const [openModelSymbol, setOpenModelSymbol] = useState<string | null>(null);

  const mergedNews14d = useMemo(() => {
    const nowMs = Date.now();
    const byId = new Map<string, HistoricalNewsSignalInput>();

    for (const item of historyNewsSignals) {
      byId.set(item.id, item);
    }

    for (const article of liveNewsList) {
      const ts =
        parseTimestampMs(article.pubDate) ??
        parseTimestampMs(article.timestamp) ??
        (Number.isFinite(article.minutesAgo) ? nowMs - article.minutesAgo * 60_000 : null);
      if (!ts) continue;
      const affected = Array.isArray(article.affectedTickers)
        ? article.affectedTickers.map((t) => t.symbol.toUpperCase()).filter(Boolean)
        : [];
      const primary = (article.targetSymbol || affected[0] || '').trim().toUpperCase();
      const symbols = Array.from(new Set([primary, ...affected].filter(Boolean)));
      if (symbols.length === 0) continue;

      byId.set(article.id, {
        id: article.id,
        symbol: primary || symbols[0],
        symbols,
        sentimentScore: Number.isFinite(article.sentimentScore) ? article.sentimentScore : 0,
        volatilityScore: article.volatilityScore ?? 55,
        timestampMs: ts,
        headline: article.headline,
        source: article.source,
      });
    }

    return filterTrailing14Days(Array.from(byId.values()), nowMs);
  }, [historyNewsSignals, liveNewsList]);

  const rawSectorGroups = useMemo(
    () =>
      groupStocksIntoSectors({
        tapeStocks,
        watchlistSymbols,
        quotesBySymbol,
        includeBenchmarks: true,
        includeAllUniverse: true,
      }),
    [tapeStocks, watchlistSymbols, quotesBySymbol]
  );

  const signalModelsBySymbol = useMemo(() => {
    const nowMs = Date.now();
    const newsBySymbol = new Map<string, HistoricalNewsSignalInput[]>();
    for (const item of mergedNews14d) {
      const targets = new Set<string>();
      if (item.symbol) targets.add(item.symbol.toUpperCase());
      if (Array.isArray(item.symbols)) {
        for (const s of item.symbols) targets.add(s.toUpperCase());
      }
      for (const sym of targets) {
        const list = newsBySymbol.get(sym);
        if (list) list.push(item);
        else newsBySymbol.set(sym, [item]);
      }
    }

    const models: Record<string, StochasticSignalModelResult> = {};
    for (const group of rawSectorGroups) {
      for (const stock of group.stocks) {
        const upper = stock.symbol.toUpperCase();
        const latestQuote =
          stock.hasRealQuote && stock.price > 0
            ? {
                price: stock.price,
                changePct: stock.changePct,
                timestampMs: parseTimestampMs(stock.lastUpdatedAt) ?? nowMs,
              }
            : null;
        models[upper] = computeStochasticSignalForSymbol({
          symbol: upper,
          newsItems: newsBySymbol.get(upper) ?? [],
          pricePoints: historyPricePointsBySymbol[upper] ?? [],
          latestQuote,
          nowMs,
        });
      }
    }
    return models;
  }, [rawSectorGroups, mergedNews14d, historyPricePointsBySymbol]);

  const sectorGroups = useMemo(
    () =>
      groupStocksIntoSectors({
        tapeStocks,
        watchlistSymbols,
        quotesBySymbol,
        includeBenchmarks: true,
        includeAllUniverse: true,
        signalModels: signalModelsBySymbol,
      }),
    [tapeStocks, watchlistSymbols, quotesBySymbol, signalModelsBySymbol]
  );

  const visibleGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sectorGroups
      .filter((group) => activeBucket === 'ALL' || group.definition.id === activeBucket)
      .map((group) => {
        const filteredStocks = q
          ? group.stocks.filter(
              (s) =>
                s.symbol.toLowerCase().includes(q) ||
                s.name.toLowerCase().includes(q) ||
                s.exchange.toLowerCase().includes(q) ||
                group.definition.label.toLowerCase().includes(q) ||
                group.definition.shortLabel.toLowerCase().includes(q)
            )
          : group.stocks;

        const sortCfg = sectorSortOverrides[group.definition.id] ?? globalSort;
        const sortedStocks = sortSectorStocks(
          filteredStocks,
          sortCfg.key,
          sortCfg.dir,
          signalModelsBySymbol
        );

        return {
          ...group,
          stocks: sortedStocks,
          sortCfg,
          isOverridden: Boolean(sectorSortOverrides[group.definition.id]),
        };
      })
      .filter((group) => group.stocks.length > 0 || !q);
  }, [sectorGroups, activeBucket, searchQuery, globalSort, sectorSortOverrides, signalModelsBySymbol]);

  const overviewStats = useMemo(() => {
    const totalTickers = sectorGroups.reduce((sum, g) => sum + g.stocks.length, 0);
    const totalQuoted = sectorGroups.reduce((sum, g) => sum + g.quotedCount, 0);
    const advancingSectors = sectorGroups.filter(
      (g) => g.avgChangePct !== null && g.avgChangePct > 0
    ).length;
    const decliningSectors = sectorGroups.filter(
      (g) => g.avgChangePct !== null && g.avgChangePct < 0
    ).length;
    const modelValues = Object.values(signalModelsBySymbol);
    const withNewsCount = modelValues.filter((m) => m.mode === 'NEWS_AND_PRICE').length;
    const conflictsResolved = modelValues.filter((m) => m.hasConflictingNews).length;
    return {
      totalTickers,
      totalQuoted,
      advancingSectors,
      decliningSectors,
      withNewsCount,
      conflictsResolved,
    };
  }, [sectorGroups, signalModelsBySymbol]);

  const handleGlobalSortSelect = (key: SectorSortKey) => {
    const defaultDir = SORT_OPTIONS.find((o) => o.key === key)?.defaultDir ?? 'desc';
    setGlobalSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: defaultDir }
    );
    setSectorSortOverrides({});
  };

  const handleToggleGlobalDir = () => {
    setGlobalSort((prev) => ({ ...prev, dir: prev.dir === 'desc' ? 'asc' : 'desc' }));
    setSectorSortOverrides({});
  };

  const handleSectorColumnSort = (sectorId: SectorBucketId, key: SectorSortKey) => {
    const current = sectorSortOverrides[sectorId] ?? globalSort;
    const defaultDir = SORT_OPTIONS.find((o) => o.key === key)?.defaultDir ?? 'desc';
    const nextDir: SortDirection =
      current.key === key ? (current.dir === 'desc' ? 'asc' : 'desc') : defaultDir;
    setSectorSortOverrides((prev) => ({
      ...prev,
      [sectorId]: { key, dir: nextDir },
    }));
  };

  const toggleCollapseSector = (sectorId: SectorBucketId) => {
    setCollapsedSectors((prev) => {
      const nextCollapsed = !prev[sectorId];
      if (!nextCollapsed && onLoadSectorQuotes) {
        const group = sectorGroups.find((g) => g.definition.id === sectorId);
        if (group) {
          onLoadSectorQuotes(
            sectorId,
            group.stocks.slice(0, 24).map((s) => s.symbol)
          );
        }
      }
      return { ...prev, [sectorId]: nextCollapsed };
    });
  };

  const toggleShowAllRows = (sectorId: SectorBucketId, stocks: StockTicker[]) => {
    setExpandedRowsSectors((prev) => {
      const willShowAll = !prev[sectorId];
      if (willShowAll && onLoadSectorQuotes) {
        const unquoted = stocks
          .filter((s) => !s.hasRealQuote || s.price <= 0)
          .slice(0, 48)
          .map((s) => s.symbol);
        if (unquoted.length > 0) {
          onLoadSectorQuotes(sectorId, unquoted);
        }
      }
      return { ...prev, [sectorId]: willShowAll };
    });
  };

  const renderSortIcon = (
    activeKey: SectorSortKey,
    dir: SortDirection,
    colKey: SectorSortKey
  ) => {
    if (activeKey !== colKey) {
      return <ArrowUpDown className="w-3 h-3 text-zinc-600 inline ml-1 shrink-0" />;
    }
    return dir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-white inline ml-1 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-white inline ml-1 shrink-0" />
    );
  };

  const renderModelDetailDrawer = (stock: StockTicker, model: StochasticSignalModelResult) => {
    const modeBadge =
      model.mode === 'NEWS_AND_PRICE'
        ? {
            label: '14D News + Price',
            cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/25',
          }
        : model.mode === 'PRICE_ONLY'
        ? {
            label: 'Price Trend Only',
            cls: 'bg-white/[0.06] text-zinc-300 border-white/[0.12]',
          }
        : {
            label: 'Insufficient 14D Data',
            cls: 'bg-white/[0.04] text-zinc-500 border-white/[0.08]',
          };

    return (
      <tr className="bg-black/60 border-b border-white/[0.06]">
        <td colSpan={5} className="px-4 py-3">
          <div
            data-testid={`model-detail-${stock.symbol}`}
            className="bg-[#111111] border border-white/[0.08] rounded-xl p-4 flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-indigo-400" />
                <span className="text-xs font-mono font-semibold text-white">
                  {stock.symbol} · 14D Quant Model
                </span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${modeBadge.cls}`}
                >
                  {modeBadge.label}
                </span>
                {model.hasConflictingNews && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border bg-amber-500/10 text-amber-300 border-amber-500/25 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    Conflict Resolved
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenModelSymbol(null);
                }}
                className="text-zinc-500 hover:text-white p-1 rounded-full hover:bg-white/[0.06] cursor-pointer transition-colors"
                aria-label={`Close ${stock.symbol} model breakdown`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono tabular-nums">
              <div className="bg-black/50 border border-white/[0.06] rounded-xl px-3 py-2.5">
                <span className="text-[10px] text-zinc-500 block mb-0.5">14D News Count</span>
                <span className="text-white font-semibold">
                  {model.newsCount14d}{' '}
                  <span className="text-[10px] font-normal text-zinc-500">
                    ({model.bullishNewsCount}B/{model.bearishNewsCount}S/{model.neutralNewsCount}N)
                  </span>
                </span>
              </div>

              <div className="bg-black/50 border border-white/[0.06] rounded-xl px-3 py-2.5">
                <span className="text-[10px] text-zinc-500 block mb-0.5">EMA Sent. Drift</span>
                <span
                  className={`font-semibold ${
                    model.emaSentimentDrift > 0.05
                      ? 'text-emerald-400'
                      : model.emaSentimentDrift < -0.05
                      ? 'text-rose-400'
                      : 'text-zinc-200'
                  }`}
                >
                  {model.emaSentimentDrift >= 0 ? '+' : ''}
                  {model.emaSentimentDrift.toFixed(2)}{' '}
                  <span className="text-[10px] font-normal text-zinc-500">
                    (d {model.sentimentDispersion.toFixed(2)})
                  </span>
                </span>
              </div>

              <div className="bg-black/50 border border-white/[0.06] rounded-xl px-3 py-2.5">
                <span className="text-[10px] text-zinc-500 block mb-0.5">GBM 5D P(Up)</span>
                <span
                  className={`font-semibold ${
                    model.stochasticUpProbability >= 55
                      ? 'text-emerald-400'
                      : model.stochasticUpProbability <= 45
                      ? 'text-rose-400'
                      : 'text-zinc-200'
                  }`}
                >
                  {model.mode === 'INSUFFICIENT_DATA'
                    ? 'N/A'
                    : `${model.stochasticUpProbability}%`}
                </span>
              </div>

              <div className="bg-black/50 border border-white/[0.06] rounded-xl px-3 py-2.5">
                <span className="text-[10px] text-zinc-500 block mb-0.5">Exp. 5D Drift / σ</span>
                <span className="text-white font-semibold">
                  {model.stochasticDriftPct === null
                    ? 'N/A'
                    : `${model.stochasticDriftPct >= 0 ? '+' : ''}${model.stochasticDriftPct.toFixed(
                        2
                      )}%`}
                  {model.stochasticVolatilityPct !== null && (
                    <span className="text-[10px] font-normal text-zinc-500 ml-1">
                      σ {model.stochasticVolatilityPct.toFixed(1)}%
                    </span>
                  )}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
              <p className="min-w-0 leading-relaxed">{model.rationale}</p>
              <span className="text-[10px] font-mono text-zinc-500 shrink-0 tabular-nums">
                14D window · {model.pricePointCount14d} pts · score{' '}
                <strong className="text-zinc-200">
                  {model.compositeScore >= 0 ? '+' : ''}
                  {model.compositeScore.toFixed(1)}
                </strong>
              </span>
            </div>
          </div>
        </td>
      </tr>
    );
  };

  const renderSectorCard = (
    group: SectorGroup & {
      sortCfg: { key: SectorSortKey; dir: SortDirection };
      isOverridden: boolean;
    }
  ) => {
    const { definition, stocks, avgChangePct, topMover, quotedCount, sortCfg, isOverridden } = group;
    const avgPositive = avgChangePct !== null && avgChangePct >= 0;
    const isCollapsed = Boolean(collapsedSectors[definition.id]);
    const showAllRows = Boolean(expandedRowsSectors[definition.id]);
    const displayedStocks =
      showAllRows || searchQuery.trim().length > 0
        ? stocks
        : stocks.slice(0, DEFAULT_VISIBLE_ROWS);
    const hasMoreRows = !searchQuery.trim() && stocks.length > DEFAULT_VISIBLE_ROWS;
    const unquotedCount = Math.max(0, stocks.length - quotedCount);

    return (
      <section
        key={definition.id}
        data-testid={`sector-card-${definition.id}`}
        className="bg-[#0a0a0a] border border-white/[0.08] hover:border-white/[0.14] rounded-2xl flex flex-col overflow-hidden transition-colors"
      >
        {/* Sector Header */}
        <div className="px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => toggleCollapseSector(definition.id)}
                className="flex items-center gap-1.5 text-left cursor-pointer group"
                aria-expanded={!isCollapsed}
                aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${definition.label}`}
              >
                {isCollapsed ? (
                  <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-white shrink-0 transition-colors" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-zinc-500 group-hover:text-white shrink-0 transition-colors" />
                )}
                <h2 className="text-sm font-semibold text-white tracking-tight group-hover:text-indigo-300 transition-colors">
                  {definition.label}
                </h2>
              </button>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono text-zinc-400 tabular-nums">
                {stocks.length}
              </span>
              {isOverridden && (
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-400/25 text-[10px] font-mono text-indigo-300">
                  Custom sort
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 mt-1 pl-5">{definition.description}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0 tabular-nums">
            <div className="bg-[#111111] border border-white/[0.08] rounded-xl px-3 py-1.5 text-right">
              <span className="text-[10px] text-zinc-500 block">Avg Δ%</span>
              <span
                data-testid={`sector-avg-${definition.id}`}
                className={`text-xs font-mono font-semibold ${
                  avgChangePct === null
                    ? 'text-zinc-500'
                    : avgPositive
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {avgChangePct === null
                  ? 'N/A'
                  : `${avgPositive ? '+' : ''}${avgChangePct.toFixed(2)}%`}
              </span>
            </div>

            <button
              type="button"
              disabled={!topMover}
              onClick={() => topMover && onSelectStock(topMover.symbol)}
              className="bg-[#111111] border border-white/[0.08] hover:border-white/[0.2] disabled:opacity-60 rounded-xl px-3 py-1.5 text-right transition-colors cursor-pointer disabled:cursor-default"
              title={
                topMover
                  ? `Open ${topMover.symbol} chart (top mover across all ${quotedCount} quoted tickers)`
                  : 'Awaiting live quotes to compute top mover'
              }
            >
              <span className="text-[10px] text-zinc-500 block">Top Mover</span>
              {topMover ? (
                <span className="text-xs font-mono font-semibold flex items-center gap-1.5 text-white">
                  <span>{topMover.symbol}</span>
                  <span className={topMover.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {topMover.changePct >= 0 ? '+' : ''}
                    {topMover.changePct.toFixed(2)}%
                  </span>
                </span>
              ) : (
                <span className="text-xs font-mono text-zinc-500">N/A</span>
              )}
            </button>

            {onLoadSectorQuotes && unquotedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  onLoadSectorQuotes(
                    definition.id,
                    stocks
                      .filter((s) => !s.hasRealQuote || s.price <= 0)
                      .slice(0, 24)
                      .map((s) => s.symbol)
                  )
                }
                disabled={isRefreshing}
                className="hidden sm:flex items-center gap-1.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/[0.16] rounded-full px-3 py-2 text-[11px] font-mono text-zinc-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                title={`Fetch next batch of up to 24 quotes in ${definition.label}`}
              >
                <Database className="w-3 h-3" />
                <span>+{Math.min(24, unquotedCount)}</span>
              </button>
            )}
          </div>
        </div>

        {/* Tickers Table */}
        {!isCollapsed && (
          <>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="bg-black/40 border-b border-white/[0.06] text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'ticker')}
                        className="hover:text-white cursor-pointer inline-flex items-center uppercase transition-colors"
                      >
                        Ticker {renderSortIcon(sortCfg.key, sortCfg.dir, 'ticker')}
                      </button>
                    </th>
                    <th className="hidden sm:table-cell py-2.5 px-2 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'exchange')}
                        className="hover:text-white cursor-pointer inline-flex items-center uppercase transition-colors"
                      >
                        Exch {renderSortIcon(sortCfg.key, sortCfg.dir, 'exchange')}
                      </button>
                    </th>
                    <th className="py-2.5 px-2 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'price')}
                        className="hover:text-white cursor-pointer inline-flex items-center uppercase ml-auto transition-colors"
                      >
                        Price {renderSortIcon(sortCfg.key, sortCfg.dir, 'price')}
                      </button>
                    </th>
                    <th className="py-2.5 px-2 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'changePct')}
                        className="hover:text-white cursor-pointer inline-flex items-center uppercase ml-auto transition-colors"
                      >
                        Day Δ% {renderSortIcon(sortCfg.key, sortCfg.dir, 'changePct')}
                      </button>
                    </th>
                    <th className="py-2.5 px-4 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'signal')}
                        className="hover:text-white cursor-pointer inline-flex items-center uppercase ml-auto transition-colors"
                      >
                        Signal {renderSortIcon(sortCfg.key, sortCfg.dir, 'signal')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {displayedStocks.map((stock) => {
                    const hasQuote = Boolean(stock.hasRealQuote && stock.price > 0);
                    const isUp = stock.changePct >= 0;
                    const isSelected = selectedSymbol.toUpperCase() === stock.symbol.toUpperCase();
                    const statusDot = getQuoteStatusDot(stock);
                    const model = signalModelsBySymbol[stock.symbol.toUpperCase()];
                    const isModelOpen = openModelSymbol === stock.symbol.toUpperCase();

                    return (
                      <React.Fragment key={stock.symbol}>
                        <tr
                          onClick={() => onSelectStock(stock.symbol)}
                          className={`transition-colors cursor-pointer group ${
                            isSelected ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <td className="py-2.5 px-4">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectStock(stock.symbol);
                              }}
                              className="text-left flex items-center gap-2 min-w-0 cursor-pointer"
                              aria-label={`Open ${stock.symbol} ${stock.name} chart`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDot.colorClass}`}
                                title={`Quote status: ${statusDot.label}`}
                              />
                              <span className="font-mono font-semibold text-white group-hover:text-indigo-300 transition-colors">
                                {stock.symbol}
                              </span>
                              <span className="hidden sm:inline text-xs text-zinc-500 truncate max-w-[130px] md:max-w-[180px]">
                                {stock.name}
                              </span>
                              <ArrowUpRight className="w-3 h-3 text-zinc-600 group-hover:text-zinc-300 shrink-0 transition-colors" />
                            </button>
                          </td>
                          <td className="hidden sm:table-cell py-2.5 px-2">
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.03] border border-white/[0.07] text-zinc-400">
                              {stock.exchange}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-medium text-zinc-100 whitespace-nowrap">
                            <span className={hasQuote ? '' : 'text-zinc-600'}>
                              {formatPrice(stock)}
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-mono font-medium whitespace-nowrap ${
                              !hasQuote
                                ? 'text-zinc-600'
                                : isUp
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {hasQuote ? (
                              <span className="inline-flex items-center justify-end gap-0.5">
                                {isUp ? (
                                  <TrendingUp className="w-3 h-3" />
                                ) : (
                                  <TrendingDown className="w-3 h-3" />
                                )}
                                {isUp ? '+' : ''}
                                {stock.changePct.toFixed(2)}%
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span
                                className={`inline-block text-[10px] font-mono font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${getSignalBadgeClass(
                                  stock.algoSignal
                                )}`}
                              >
                                {stock.algoSignal}
                              </span>
                              {model && (
                                <button
                                  type="button"
                                  data-testid={`model-btn-${stock.symbol}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenModelSymbol((prev) =>
                                      prev === stock.symbol.toUpperCase()
                                        ? null
                                        : stock.symbol.toUpperCase()
                                    );
                                  }}
                                  aria-expanded={isModelOpen}
                                  aria-label={`Inspect 14-day stochastic model for ${stock.symbol}`}
                                  title={model.rationale}
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono border transition-colors cursor-pointer inline-flex items-center gap-0.5 ${
                                    isModelOpen
                                      ? 'bg-white text-black border-white font-semibold'
                                      : model.hasConflictingNews
                                      ? 'bg-amber-500/10 text-amber-300 border-amber-500/25 hover:border-amber-400/50'
                                      : model.mode === 'NEWS_AND_PRICE'
                                      ? 'bg-indigo-500/10 text-indigo-300 border-indigo-400/25 hover:border-indigo-400/50'
                                      : 'bg-white/[0.03] text-zinc-500 border-white/[0.08] hover:text-zinc-200 hover:border-white/20'
                                  }`}
                                >
                                  {model.mode === 'INSUFFICIENT_DATA'
                                    ? '—'
                                    : model.mode === 'NEWS_AND_PRICE'
                                    ? `${model.newsCount14d}N·${model.confidence}%`
                                    : `P·${model.confidence}%`}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isModelOpen && model && renderModelDetailDrawer(stock, model)}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Footer Summary + Show All Toggle */}
            <div className="px-5 py-3 bg-black/30 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-500 tabular-nums">
              <div className="flex items-center gap-3">
                <span>
                  Quoted <strong className="text-zinc-300">{quotedCount}/{stocks.length}</strong>
                </span>
                {hasMoreRows && (
                  <button
                    type="button"
                    data-testid={`sector-toggle-rows-${definition.id}`}
                    onClick={() => toggleShowAllRows(definition.id, stocks)}
                    className="px-3 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-[11px] font-sans font-medium transition-colors cursor-pointer"
                  >
                    {showAllRows ? `Show top ${DEFAULT_VISIBLE_ROWS}` : `Show all (${stocks.length})`}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-emerald-400">Buy {group.bullishCount}</span>
                <span className="text-zinc-500">Hold {group.holdCount}</span>
                <span className="text-rose-400">Short {group.bearishCount}</span>
              </div>
            </div>
          </>
        )}
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* Header Control Bar */}
      <div className="bg-[#0a0a0a] border border-white/[0.08] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/[0.04] text-indigo-300 border border-white/[0.08] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-white tracking-tight">
                Sector Breakdown Matrix
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-zinc-300 tabular-nums">
                8 sectors · {overviewStats.totalTickers} tickers
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-zinc-400 tabular-nums">
                {overviewStats.totalQuoted}/{overviewStats.totalTickers} quoted
              </span>
              <span
                className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-400/20 text-[11px] font-mono text-indigo-300 tabular-nums"
                title={
                  historyCutoffIso
                    ? `14-day strict cutoff: ${historyCutoffIso.slice(0, 10)}`
                    : 'Trailing 14-day EMA sentiment decay + GBM stochastic drift-diffusion model'
                }
              >
                14D quant · {overviewStats.withNewsCount} w/ news
                {overviewStats.conflictsResolved > 0 && ` · ${overviewStats.conflictsResolved} conflicts`}
              </span>
              {batchProgressText && (
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-[11px] font-mono text-indigo-200 tabular-nums">
                  {batchProgressText}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 mt-1">
              Full 561-security universe grouped across 8 sectors with 14-day EMA sentiment decay and stochastic drift-diffusion signals.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="hidden sm:flex items-center gap-2.5 bg-black/50 border border-white/[0.08] rounded-full px-3.5 py-1.5 text-[11px] font-mono tabular-nums">
            <span className="text-emerald-400">Up {overviewStats.advancingSectors}</span>
            <span className="text-white/10">·</span>
            <span className="text-rose-400">Down {overviewStats.decliningSectors}</span>
          </div>

          <div className="relative flex-1 sm:flex-none sm:w-52">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter ticker, name, sector..."
              aria-label="Filter sectors and tickers"
              className="w-full bg-black border border-white/[0.08] focus:border-white/25 rounded-full pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={onRefreshQuotes}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-black font-medium text-xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Sectors</span>
          </button>
        </div>
      </div>

      {/* Global Sort Bar + Status Legend */}
      <div className="bg-[#0a0a0a] border border-white/[0.08] rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[11px] text-zinc-500 shrink-0 mr-1.5">Sort all</span>
          {SORT_OPTIONS.map((opt) => {
            const isActive = globalSort.key === opt.key && Object.keys(sectorSortOverrides).length === 0;
            return (
              <button
                key={opt.key}
                type="button"
                data-testid={`global-sort-${opt.key}`}
                onClick={() => handleGlobalSortSelect(opt.key)}
                className={`px-3 py-1 rounded-full text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
                  isActive
                    ? 'bg-white text-black border-white font-medium'
                    : 'bg-white/[0.03] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/[0.16]'
                }`}
              >
                <span>{opt.label}</span>
                {isActive &&
                  (globalSort.dir === 'asc' ? (
                    <ArrowUp className="w-3 h-3" />
                  ) : (
                    <ArrowDown className="w-3 h-3" />
                  ))}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleToggleGlobalDir}
            className="px-3 py-1 rounded-full text-xs font-mono bg-white/[0.04] text-zinc-300 border border-white/[0.08] hover:text-white hover:border-white/[0.16] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            aria-label={`Toggle global sort direction (currently ${globalSort.dir})`}
          >
            {globalSort.dir === 'asc' ? 'Asc ↑' : 'Desc ↓'}
          </button>
        </div>

        <div className="hidden md:flex items-center gap-4 text-[11px] text-zinc-500 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Live
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" /> Cached
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-zinc-700" /> Unloaded
          </span>
          <span className="font-mono text-indigo-300">nN·% = 14D</span>
          <span className="font-mono text-zinc-400">P·% = Price</span>
        </div>
      </div>

      {/* Sector Quick-Jump Filter Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveBucket('ALL')}
          className={`px-3.5 py-1.5 rounded-full text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeBucket === 'ALL'
              ? 'bg-white text-black border-white font-medium'
              : 'bg-[#0a0a0a] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/[0.16]'
          }`}
        >
          All Sectors ({sectorGroups.length})
        </button>
        {sectorGroups.map((group) => {
          const isActive = activeBucket === group.definition.id;
          return (
            <button
              key={group.definition.id}
              type="button"
              onClick={() => setActiveBucket(group.definition.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                isActive
                  ? 'bg-white text-black border-white font-medium'
                  : 'bg-[#0a0a0a] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/[0.16]'
              }`}
            >
              <span>{group.definition.shortLabel}</span>
              <span className={`ml-1.5 text-[11px] font-mono ${isActive ? 'text-black/60' : 'text-zinc-500'}`}>
                {group.stocks.length}
              </span>
              {group.avgChangePct !== null && (
                <span
                  className={`ml-2 font-mono text-[11px] ${
                    isActive
                      ? 'text-black/80'
                      : group.avgChangePct >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {group.avgChangePct >= 0 ? '+' : ''}
                  {group.avgChangePct.toFixed(1)}%
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 8-Sector Grid */}
      {visibleGroups.length === 0 ? (
        <div className="bg-[#0a0a0a] border border-white/[0.08] rounded-2xl p-12 text-center text-sm text-zinc-500">
          No sectors or tickers match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {visibleGroups.map(renderSectorCard)}
        </div>
      )}
    </div>
  );
};
