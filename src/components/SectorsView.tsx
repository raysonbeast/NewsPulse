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
    return 'bg-[#00c805] text-black border border-[#00c805]';
  }
  if (action === 'BUY') {
    return 'bg-[#00c805]/15 text-[#22c55e] border border-[#00c805]/40';
  }
  if (action === 'STRONG SHORT') {
    return 'bg-[#ff3b30] text-white border border-[#ff3b30]';
  }
  if (action === 'SHORT') {
    return 'bg-[#ff3b30]/15 text-[#ef4444] border border-[#ff3b30]/40';
  }
  return 'bg-[#14181f] text-gray-300 border border-[#262c36]';
}

function getQuoteStatusDot(stock: StockTicker): { colorClass: string; label: string } {
  if (!stock.hasRealQuote || stock.price <= 0) {
    return { colorClass: 'bg-gray-600', label: 'UNLOADED' };
  }
  if (stock.dataStatus === 'LIVE') {
    return { colorClass: 'bg-[#22c55e]', label: 'LIVE' };
  }
  return { colorClass: 'bg-[#f59e0b]', label: 'CACHED' };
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

  // Global sort + per-sector overrides (clearing overrides whenever global sort changes)
  const [globalSort, setGlobalSort] = useState<{ key: SectorSortKey; dir: SortDirection }>({
    key: 'changePct',
    dir: 'desc',
  });
  const [sectorSortOverrides, setSectorSortOverrides] = useState<
    Partial<Record<SectorBucketId, { key: SectorSortKey; dir: SortDirection }>>
  >({});

  // Collapsible and Show-All pagination state per sector
  const [collapsedSectors, setCollapsedSectors] = useState<Record<string, boolean>>({});
  const [expandedRowsSectors, setExpandedRowsSectors] = useState<Record<string, boolean>>({});

  // Expandable 14D stochastic model detail drawer per ticker
  const [openModelSymbol, setOpenModelSymbol] = useState<string | null>(null);

  // Merge strictly trailing 14-day news from live feed + server DB history (zero synthetic news)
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

  // Base 561-ticker sector grouping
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

  // Index 14D news by symbol once for fast O(N) computation across all 561 tickers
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

  // Re-group with unified 14D stochastic signals so sector BUY/HOLD/SHORT tallies match rows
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
    // Clear per-sector overrides so global sort applies uniformly across all 8 sectors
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
      // Trigger on-demand live batch fetch when expanding a sector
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
        // Load unquoted symbols inside this sector in background (parent batches <= 24)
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
      return <ArrowUpDown className="w-2.5 h-2.5 text-gray-600 inline ml-0.5 shrink-0" />;
    }
    return dir === 'asc' ? (
      <ArrowUp className="w-2.5 h-2.5 text-[#ff9900] inline ml-0.5 shrink-0" />
    ) : (
      <ArrowDown className="w-2.5 h-2.5 text-[#ff9900] inline ml-0.5 shrink-0" />
    );
  };

  const renderModelDetailDrawer = (stock: StockTicker, model: StochasticSignalModelResult) => {
    const modeBadge =
      model.mode === 'NEWS_AND_PRICE'
        ? {
            label: '14D NEWS + PRICE',
            cls: 'bg-[#38bdf8]/15 text-[#38bdf8] border-[#38bdf8]/40',
          }
        : model.mode === 'PRICE_ONLY'
        ? {
            label: 'PRICE TREND ONLY',
            cls: 'bg-[#ff9900]/15 text-[#ffb000] border-[#ff9900]/40',
          }
        : {
            label: 'INSUFFICIENT 14D DATA',
            cls: 'bg-[#14181f] text-gray-400 border-[#262c36]',
          };

    return (
      <tr className="bg-[#08090a] border-b border-[#262c36]">
        <td colSpan={5} className="px-3 py-2.5">
          <div
            data-testid={`model-detail-${stock.symbol}`}
            className="bg-[#0f1216] border border-[#262c36] rounded-[2px] p-2.5 flex flex-col gap-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#ff9900]" />
                <span className="text-[10px] font-mono font-bold text-[#ffb000]">
                  {stock.symbol} &middot; 14D QUANT MODEL
                </span>
                <span
                  className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-[2px] border ${modeBadge.cls}`}
                >
                  {modeBadge.label}
                </span>
                {model.hasConflictingNews && (
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-[2px] border bg-[#f59e0b]/15 text-[#f59e0b] border-[#f59e0b]/40 inline-flex items-center gap-1">
                    <AlertTriangle className="w-2.5 h-2.5" />
                    CONFLICT RESOLVED
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenModelSymbol(null);
                }}
                className="text-gray-500 hover:text-gray-200 p-0.5 cursor-pointer"
                aria-label={`Close ${stock.symbol} model breakdown`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono tabular-nums">
              <div className="bg-[#08090a] border border-[#262c36] rounded-[2px] px-2 py-1.5">
                <span className="text-[9px] text-gray-500 block">14D NEWS COUNT</span>
                <span className="text-gray-100 font-bold">
                  {model.newsCount14d}{' '}
                  <span className="text-[9px] font-normal text-gray-400">
                    ({model.bullishNewsCount}B/{model.bearishNewsCount}S/{model.neutralNewsCount}N)
                  </span>
                </span>
              </div>

              <div className="bg-[#08090a] border border-[#262c36] rounded-[2px] px-2 py-1.5">
                <span className="text-[9px] text-gray-500 block">EMA SENT. DRIFT</span>
                <span
                  className={`font-bold ${
                    model.emaSentimentDrift > 0.05
                      ? 'text-[#22c55e]'
                      : model.emaSentimentDrift < -0.05
                      ? 'text-[#ef4444]'
                      : 'text-gray-300'
                  }`}
                >
                  {model.emaSentimentDrift >= 0 ? '+' : ''}
                  {model.emaSentimentDrift.toFixed(2)}{' '}
                  <span className="text-[9px] font-normal text-gray-500">
                    (disp {model.sentimentDispersion.toFixed(2)})
                  </span>
                </span>
              </div>

              <div className="bg-[#08090a] border border-[#262c36] rounded-[2px] px-2 py-1.5">
                <span className="text-[9px] text-gray-500 block">GBM 5D P(UP)</span>
                <span
                  className={`font-bold ${
                    model.stochasticUpProbability >= 55
                      ? 'text-[#22c55e]'
                      : model.stochasticUpProbability <= 45
                      ? 'text-[#ef4444]'
                      : 'text-gray-300'
                  }`}
                >
                  {model.mode === 'INSUFFICIENT_DATA'
                    ? 'N/A'
                    : `${model.stochasticUpProbability}%`}
                </span>
              </div>

              <div className="bg-[#08090a] border border-[#262c36] rounded-[2px] px-2 py-1.5">
                <span className="text-[9px] text-gray-500 block">EXP. 5D DRIFT / σ</span>
                <span className="text-gray-100 font-bold">
                  {model.stochasticDriftPct === null
                    ? 'N/A'
                    : `${model.stochasticDriftPct >= 0 ? '+' : ''}${model.stochasticDriftPct.toFixed(
                        2
                      )}%`}
                  {model.stochasticVolatilityPct !== null && (
                    <span className="text-[9px] font-normal text-gray-500 ml-1">
                      σ {model.stochasticVolatilityPct.toFixed(1)}%
                    </span>
                  )}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-gray-400">
              <p className="min-w-0 leading-snug">{model.rationale}</p>
              <span className="text-[9px] font-mono text-gray-500 shrink-0 tabular-nums">
                WINDOW: 14D STRICT &middot; PTS: {model.pricePointCount14d} &middot; SCORE:{' '}
                <strong className="text-gray-300">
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
        className="bg-[#0f1216] border border-[#262c36] rounded-[2px] flex flex-col overflow-hidden"
      >
        {/* Sector Header */}
        <div
          className="px-3 py-2 bg-[#08090a] border-b border-[#262c36] flex flex-wrap items-start justify-between gap-2"
          style={{ borderTop: `2px solid ${definition.accentHex}` }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => toggleCollapseSector(definition.id)}
                className="flex items-center gap-1 text-left cursor-pointer group"
                aria-expanded={!isCollapsed}
                aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${definition.label}`}
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#ff9900] shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#ff9900] shrink-0" />
                )}
                <h2 className="text-xs sm:text-sm font-bold text-gray-100 uppercase tracking-wider group-hover:text-[#ffb000] transition-colors">
                  {definition.label}
                </h2>
              </button>
              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[10px] font-mono text-gray-400 tabular-nums">
                {stocks.length} TICKERS
              </span>
              {isOverridden && (
                <span className="px-1 py-0.5 rounded-[2px] bg-[#ff9900]/10 border border-[#ff9900]/40 text-[9px] font-mono text-[#ffb000]">
                  CUSTOM SORT
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-500 mt-0.5 pl-4">{definition.description}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
            <div className="bg-[#14181f] border border-[#262c36] rounded-[2px] px-2 py-1 text-right">
              <span className="text-[9px] text-gray-500 font-semibold block">AVG Δ%</span>
              <span
                data-testid={`sector-avg-${definition.id}`}
                className={`text-xs font-mono font-bold ${
                  avgChangePct === null
                    ? 'text-gray-500'
                    : avgPositive
                    ? 'text-[#22c55e]'
                    : 'text-[#ef4444]'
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
              className="bg-[#14181f] border border-[#262c36] hover:border-[#ff9900] disabled:opacity-60 disabled:hover:border-[#262c36] rounded-[2px] px-2 py-1 text-right transition-colors cursor-pointer disabled:cursor-default"
              title={
                topMover
                  ? `Open ${topMover.symbol} chart (top mover across all ${quotedCount} quoted tickers)`
                  : 'Awaiting live quotes to compute top mover'
              }
            >
              <span className="text-[9px] text-gray-500 font-semibold block">TOP MOVER</span>
              {topMover ? (
                <span className="text-xs font-mono font-bold flex items-center gap-1 text-[#ffb000]">
                  <span>{topMover.symbol}</span>
                  <span className={topMover.changePct >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'}>
                    {topMover.changePct >= 0 ? '+' : ''}
                    {topMover.changePct.toFixed(2)}%
                  </span>
                </span>
              ) : (
                <span className="text-xs font-mono font-bold text-gray-500">N/A</span>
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
                className="hidden sm:flex items-center gap-1 bg-[#14181f] hover:bg-[#1a2029] border border-[#262c36] hover:border-[#ff9900] rounded-[2px] px-2 py-2 text-[9px] font-mono font-bold text-gray-300 hover:text-[#ffb000] transition-colors cursor-pointer disabled:opacity-50"
                title={`Fetch next batch of up to 24 quotes in ${definition.label}`}
              >
                <Database className="w-3 h-3" />
                <span>LOAD +{Math.min(24, unquotedCount)}</span>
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
                  <tr className="bg-[#08090a]/60 border-b border-[#262c36] text-[10px] font-mono text-gray-500 uppercase tracking-wider">
                    <th className="py-1.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'ticker')}
                        className="hover:text-[#ffb000] cursor-pointer inline-flex items-center uppercase"
                      >
                        Ticker {renderSortIcon(sortCfg.key, sortCfg.dir, 'ticker')}
                      </button>
                    </th>
                    <th className="hidden sm:table-cell py-1.5 px-2 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'exchange')}
                        className="hover:text-[#ffb000] cursor-pointer inline-flex items-center uppercase"
                      >
                        Exch {renderSortIcon(sortCfg.key, sortCfg.dir, 'exchange')}
                      </button>
                    </th>
                    <th className="py-1.5 px-2 font-semibold text-right">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'price')}
                        className="hover:text-[#ffb000] cursor-pointer inline-flex items-center uppercase ml-auto"
                      >
                        Price {renderSortIcon(sortCfg.key, sortCfg.dir, 'price')}
                      </button>
                    </th>
                    <th className="py-1.5 px-2 font-semibold text-right">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'changePct')}
                        className="hover:text-[#ffb000] cursor-pointer inline-flex items-center uppercase ml-auto"
                      >
                        Day Δ% {renderSortIcon(sortCfg.key, sortCfg.dir, 'changePct')}
                      </button>
                    </th>
                    <th className="py-1.5 px-3 font-semibold text-right">
                      <button
                        type="button"
                        onClick={() => handleSectorColumnSort(definition.id, 'signal')}
                        className="hover:text-[#ffb000] cursor-pointer inline-flex items-center uppercase ml-auto"
                      >
                        Signal {renderSortIcon(sortCfg.key, sortCfg.dir, 'signal')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1c212b]">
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
                            isSelected ? 'bg-[#ff9900]/10' : 'hover:bg-[#14181f]'
                          }`}
                        >
                          <td className="py-1.5 px-3">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectStock(stock.symbol);
                              }}
                              className="text-left flex items-center gap-1.5 min-w-0 cursor-pointer"
                              aria-label={`Open ${stock.symbol} ${stock.name} chart`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDot.colorClass}`}
                                title={`Quote status: ${statusDot.label}`}
                              />
                              <span className="font-mono font-bold text-[#ffb000] group-hover:underline">
                                {stock.symbol}
                              </span>
                              <span className="hidden sm:inline text-[11px] text-gray-400 truncate max-w-[120px] md:max-w-[170px]">
                                {stock.name}
                              </span>
                              <ArrowUpRight className="w-3 h-3 text-gray-600 group-hover:text-[#ff9900] shrink-0" />
                            </button>
                          </td>
                          <td className="hidden sm:table-cell py-1.5 px-2">
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#08090a] border border-[#262c36] text-gray-400">
                              {stock.exchange}
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-semibold text-gray-100 whitespace-nowrap">
                            <span className={hasQuote ? '' : 'text-gray-500'}>
                              {formatPrice(stock)}
                            </span>
                          </td>
                          <td
                            className={`py-1.5 px-2 text-right font-mono font-bold whitespace-nowrap ${
                              !hasQuote
                                ? 'text-gray-500'
                                : isUp
                                ? 'text-[#22c55e]'
                                : 'text-[#ef4444]'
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
                          <td className="py-1.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <span
                                className={`inline-block text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-[2px] whitespace-nowrap ${getSignalBadgeClass(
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
                                  className={`px-1 py-0.5 rounded-[2px] text-[9px] font-mono border transition-colors cursor-pointer inline-flex items-center gap-0.5 ${
                                    isModelOpen
                                      ? 'bg-[#ff9900] text-black border-[#ff9900] font-bold'
                                      : model.hasConflictingNews
                                      ? 'bg-[#f59e0b]/15 text-[#f59e0b] border-[#f59e0b]/40 hover:border-[#ff9900]'
                                      : model.mode === 'NEWS_AND_PRICE'
                                      ? 'bg-[#38bdf8]/10 text-[#38bdf8] border-[#38bdf8]/35 hover:border-[#38bdf8]'
                                      : 'bg-[#08090a] text-gray-400 border-[#262c36] hover:border-gray-400'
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

            {/* Compact Footer Summary + Show All / Collapse Toggle */}
            <div className="px-3 py-1.5 bg-[#08090a] border-t border-[#262c36] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-gray-500 tabular-nums">
              <div className="flex items-center gap-2.5">
                <span>
                  QUOTED: <strong className="text-gray-300">{quotedCount}/{stocks.length}</strong>
                </span>
                {hasMoreRows && (
                  <button
                    type="button"
                    data-testid={`sector-toggle-rows-${definition.id}`}
                    onClick={() => toggleShowAllRows(definition.id, stocks)}
                    className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] hover:bg-[#1a2029] border border-[#262c36] hover:border-[#ff9900] text-[#ffb000] font-bold transition-colors cursor-pointer"
                  >
                    {showAllRows ? `SHOW TOP ${DEFAULT_VISIBLE_ROWS}` : `SHOW ALL (${stocks.length})`}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-[#22c55e]">BUY {group.bullishCount}</span>
                <span className="text-gray-400">HOLD {group.holdCount}</span>
                <span className="text-[#ef4444]">SHORT {group.bearishCount}</span>
              </div>
            </div>
          </>
        )}
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-3 pb-4">
      {/* Header Control Bar */}
      <div className="bg-[#0f1216] border border-[#262c36] rounded-[2px] px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-[2px] bg-[#ff9900]/10 text-[#ff9900] border border-[#ff9900]/40 shrink-0 mt-0.5 sm:mt-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-bold text-[#ff9900] uppercase tracking-wider">
                Sector Breakdown Matrix
              </h1>
              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[10px] font-mono text-[#ffb000] tabular-nums">
                8 SECTORS &middot; {overviewStats.totalTickers} TICKERS
              </span>
              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[10px] font-mono text-gray-300 tabular-nums">
                {overviewStats.totalQuoted}/{overviewStats.totalTickers} QUOTED
              </span>
              <span
                className="px-1.5 py-0.5 rounded-[2px] bg-[#38bdf8]/10 border border-[#38bdf8]/35 text-[10px] font-mono text-[#38bdf8] tabular-nums"
                title={
                  historyCutoffIso
                    ? `14-day strict cutoff: ${historyCutoffIso.slice(0, 10)}`
                    : 'Trailing 14-day EMA sentiment decay + GBM stochastic drift-diffusion model'
                }
              >
                14D QUANT &middot; {overviewStats.withNewsCount} W/ NEWS
                {overviewStats.conflictsResolved > 0 && ` · ${overviewStats.conflictsResolved} CONFLICTS`}
              </span>
              {batchProgressText && (
                <span className="px-1.5 py-0.5 rounded-[2px] bg-[#ff9900]/15 border border-[#ff9900]/40 text-[10px] font-mono text-[#ffb000] tabular-nums">
                  {batchProgressText}
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Full 561-security universe grouped across 8 sectors with 14-day EMA sentiment decay &amp; stochastic drift-diffusion signals. Click any ticker for charts or its model badge for breakdown.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="hidden sm:flex items-center gap-2 bg-[#08090a] border border-[#262c36] rounded-[2px] px-2.5 py-1 text-[10px] font-mono tabular-nums">
            <span className="text-[#22c55e] font-bold">
              UP: {overviewStats.advancingSectors}
            </span>
            <span className="text-[#262c36]">|</span>
            <span className="text-[#ef4444] font-bold">
              DOWN: {overviewStats.decliningSectors}
            </span>
          </div>

          <div className="relative flex-1 sm:flex-none sm:w-48">
            <Search className="w-3 h-3 text-gray-500 absolute left-2 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter ticker, name, sector..."
              aria-label="Filter sectors and tickers"
              className="w-full bg-[#000000] border border-[#262c36] focus:border-[#ff9900] rounded-[2px] pl-7 pr-2 py-1 text-[11px] text-gray-100 placeholder:text-gray-500 outline-none"
            />
          </div>

          <button
            type="button"
            onClick={onRefreshQuotes}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#ff9900] hover:bg-[#ffb000] text-black font-bold text-[11px] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>REFRESH SECTORS</span>
          </button>
        </div>
      </div>

      {/* Global Sort Bar + Status Legend */}
      <div className="bg-[#0f1216] border border-[#262c36] rounded-[2px] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
          <span className="text-[10px] font-mono font-bold text-gray-500 uppercase tracking-wider shrink-0 mr-1">
            SORT ALL:
          </span>
          {SORT_OPTIONS.map((opt) => {
            const isActive = globalSort.key === opt.key && Object.keys(sectorSortOverrides).length === 0;
            return (
              <button
                key={opt.key}
                type="button"
                data-testid={`global-sort-${opt.key}`}
                onClick={() => handleGlobalSortSelect(opt.key)}
                className={`px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
                  isActive
                    ? 'bg-[#ff9900] text-black border-[#ff9900]'
                    : 'bg-[#08090a] text-gray-300 border-[#262c36] hover:border-gray-500'
                }`}
              >
                <span>{opt.label}</span>
                {isActive &&
                  (globalSort.dir === 'asc' ? (
                    <ArrowUp className="w-2.5 h-2.5" />
                  ) : (
                    <ArrowDown className="w-2.5 h-2.5" />
                  ))}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleToggleGlobalDir}
            className="px-2 py-0.5 rounded-[2px] text-[10px] font-mono bg-[#14181f] text-[#ffb000] border border-[#262c36] hover:border-[#ff9900] cursor-pointer whitespace-nowrap shrink-0"
            aria-label={`Toggle global sort direction (currently ${globalSort.dir})`}
          >
            {globalSort.dir === 'asc' ? 'ASC ↑' : 'DESC ↓'}
          </button>
        </div>

        <div className="hidden md:flex items-center gap-3 text-[9px] font-mono text-gray-500 shrink-0">
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" /> LIVE
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b]" /> CACHED
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-gray-600" /> UNLOADED
          </span>
          <span className="text-[#38bdf8]">nN·% = 14D NEWS+PRICE</span>
          <span className="text-gray-400">P·% = PRICE ONLY</span>
        </div>
      </div>

      {/* Sector Quick-Jump Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveBucket('ALL')}
          className={`px-2.5 py-1 rounded-[2px] text-[10px] font-mono font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeBucket === 'ALL'
              ? 'bg-[#ff9900] text-black border-[#ff9900]'
              : 'bg-[#0f1216] text-gray-300 border-[#262c36] hover:border-gray-500'
          }`}
        >
          ALL SECTORS ({sectorGroups.length})
        </button>
        {sectorGroups.map((group) => {
          const isActive = activeBucket === group.definition.id;
          return (
            <button
              key={group.definition.id}
              type="button"
              onClick={() => setActiveBucket(group.definition.id)}
              className={`px-2.5 py-1 rounded-[2px] text-[10px] font-mono font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                isActive
                  ? 'bg-[#ff9900] text-black border-[#ff9900]'
                  : 'bg-[#0f1216] text-gray-300 border-[#262c36] hover:border-gray-500'
              }`}
            >
              <span>{group.definition.shortLabel}</span>
              <span className={`ml-1 text-[9px] ${isActive ? 'text-black/70' : 'text-gray-500'}`}>
                ({group.stocks.length})
              </span>
              {group.avgChangePct !== null && (
                <span
                  className={`ml-1.5 ${
                    isActive
                      ? 'text-black/85'
                      : group.avgChangePct >= 0
                      ? 'text-[#22c55e]'
                      : 'text-[#ef4444]'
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
        <div className="bg-[#0f1216] border border-[#262c36] rounded-[2px] p-8 text-center text-xs text-gray-400">
          No sectors or tickers match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {visibleGroups.map(renderSectorCard)}
        </div>
      )}
    </div>
  );
};
