/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  Flame,
  TrendingUp,
  TrendingDown,
  Filter,
  Search,
  Clock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Target,
  Zap,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Link2Off,
  Activity,
  FilePlus2,
  Trash2,
  Lock,
} from 'lucide-react';
import { NewsItem, TradeAction, MarketImpact } from '../utils/volatilityEngine';
import {
  sanitizeExternalNewsUrl,
  isDisplayableFeedItem,
  isManualNewsItem,
  getFeedProviderShortLabel,
  getFeedProviderActionLabel,
  balanceNewsBySector,
  VerifiedFeedProvider,
  FeedSyncSourceStatus,
  NewsFeedProvider,
} from '../utils/yahooRss';
import { ManualNewsInjectRequest } from '../utils/manualNews';
import { InjectNewsModal, ManualInjectSubmitResult } from './InjectNewsModal';
import { StockTicker } from '../data/marketData';

export interface YahooFeedStatus {
  loading: boolean;
  error: string | null;
  statusMessage: string | null;
  lastSync: string | null;
  feedUrl?: string;
  countsByProvider?: Partial<Record<VerifiedFeedProvider, number>>;
  feedStatuses?: FeedSyncSourceStatus[];
}

interface NewsVolatilityFeedProps {
  newsList: NewsItem[];
  onSelectStock: (symbol: string) => void;
  onOpenChart?: (symbol: string) => void;
  selectedCountryFilter?: string | null;
  onClearCountryFilter?: () => void;
  onRefreshAll?: () => void;
  onRefreshWireOnly?: () => void;
  isRefreshing?: boolean;
  yahooStatus?: YahooFeedStatus;
  geminiNotice?: string | null;
  quotesBySymbol?: Record<string, StockTicker>;
  analyzingArticleIds?: Set<string>;
  onInjectNews?: (payload: ManualNewsInjectRequest) => Promise<ManualInjectSubmitResult>;
  onRemoveManualNews?: (articleId: string) => Promise<void> | void;
}

export type SortMode = 'volatility' | 'impact' | 'latest' | 'buy' | 'short';

export const NewsVolatilityFeed: React.FC<NewsVolatilityFeedProps> = ({
  newsList,
  onSelectStock,
  onOpenChart,
  selectedCountryFilter,
  onClearCountryFilter,
  onRefreshAll,
  onRefreshWireOnly,
  isRefreshing = false,
  yahooStatus,
  geminiNotice = null,
  quotesBySymbol = {},
  analyzingArticleIds,
  onInjectNews,
  onRemoveManualNews,
}) => {
  const [sortMode, setSortMode] = useState<SortMode>('volatility');
  const [selectedSector, setSelectedSector] = useState<string>('ALL');
  const [selectedSource, setSelectedSource] = useState<'ALL' | NewsFeedProvider>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedNewsId, setExpandedNewsId] = useState<string | null>(null);
  const [isInjectModalOpen, setIsInjectModalOpen] = useState<boolean>(false);
  const [injectFeedbackBanner, setInjectFeedbackBanner] = useState<string | null>(null);

  const feedNews = useMemo(() => {
    return newsList.filter(isDisplayableFeedItem);
  }, [newsList]);

  const manualCount = useMemo(() => {
    return feedNews.filter(isManualNewsItem).length;
  }, [feedNews]);

  const sectors = useMemo(() => {
    const set = new Set<string>();
    feedNews.forEach((n) => {
      if (n.primarySector) set.add(n.primarySector);
    });
    return Array.from(set);
  }, [feedNews]);

  const filteredAndSortedNews = useMemo(() => {
    let result = [...feedNews];

    if (selectedCountryFilter) {
      const q = selectedCountryFilter.toLowerCase();
      result = result.filter(
        (n) =>
          n.countryCode === selectedCountryFilter ||
          n.headline.toLowerCase().includes(q) ||
          n.summary.toLowerCase().includes(q)
      );
    }

    if (selectedSector !== 'ALL') {
      result = result.filter((n) => n.primarySector === selectedSector);
    }

    if (selectedSource !== 'ALL') {
      result = result.filter((n) => (n.feedProvider ?? 'YAHOO_FINANCE_RSS') === selectedSource);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (n) =>
          n.headline.toLowerCase().includes(q) ||
          n.summary.toLowerCase().includes(q) ||
          n.primarySector.toLowerCase().includes(q) ||
          n.source.toLowerCase().includes(q) ||
          n.targetSymbol.toLowerCase().includes(q) ||
          n.affectedTickers.some(
            (t) => t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)
          )
      );
    }

    if (sortMode === 'volatility') {
      result = balanceNewsBySector(result, {
        topN: 10,
        maxPerSectorInTop: 2,
        scoreFn: (item) => item.trendAnalysis?.volatilityScore ?? item.volatilityScore,
      });
    } else if (sortMode === 'impact') {
      result = balanceNewsBySector(result, {
        topN: 10,
        maxPerSectorInTop: 2,
        scoreFn: (item) => item.impactScore,
      });
    } else if (sortMode === 'latest') {
      result.sort((a, b) => a.minutesAgo - b.minutesAgo);
    } else if (sortMode === 'buy') {
      result = result.filter((n) => n.primaryAction.includes('BUY'));
      result.sort((a, b) => b.volatilityScore - a.volatilityScore);
    } else if (sortMode === 'short') {
      result = result.filter((n) => n.primaryAction.includes('SHORT'));
      result.sort((a, b) => b.volatilityScore - a.volatilityScore);
    }

    return result;
  }, [feedNews, sortMode, selectedSector, selectedSource, searchQuery, selectedCountryFilter]);

  const providerCounts = useMemo(() => {
    const counts: Record<VerifiedFeedProvider, number> = {
      YAHOO_FINANCE_RSS: 0,
      CNBC_RSS: 0,
      FT_RSS: 0,
      WSJ_RSS: 0,
    };
    for (const item of feedNews) {
      const p = item.feedProvider;
      if (p && p !== 'MANUAL_INJECTION') {
        counts[p] = (counts[p] ?? 0) + 1;
      }
    }
    return counts;
  }, [feedNews]);

  const failedFeedCount = useMemo(() => {
    if (!yahooStatus?.feedStatuses) return 0;
    return yahooStatus.feedStatuses.filter((f) => !f.ok).length;
  }, [yahooStatus?.feedStatuses]);

  const getProviderBadgeClass = (provider?: NewsFeedProvider): string => {
    switch (provider) {
      case 'CNBC_RSS':
        return 'bg-sky-500/10 text-sky-300 border-sky-500/20';
      case 'FT_RSS':
        return 'bg-amber-500/10 text-amber-200 border-amber-500/20';
      case 'WSJ_RSS':
        return 'bg-white/[0.06] text-zinc-200 border-white/[0.12]';
      case 'MANUAL_INJECTION':
        return 'bg-indigo-500/15 text-indigo-300 border-indigo-400/25';
      case 'YAHOO_FINANCE_RSS':
      default:
        return 'bg-violet-500/10 text-violet-300 border-violet-500/20';
    }
  };

  const handleRefreshWireClick = onRefreshWireOnly ?? onRefreshAll;

  const getImpactBadge = (impact: MarketImpact) => {
    switch (impact) {
      case 'CRITICAL':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-500/10 text-rose-300 border border-rose-500/20 tabular-nums">
            Critical
          </span>
        );
      case 'HIGH':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20 tabular-nums">
            High Impact
          </span>
        );
      case 'MEDIUM':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 tabular-nums">
            Medium
          </span>
        );
      case 'LOW':
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.04] text-zinc-400 border border-white/[0.08] tabular-nums">
            Low
          </span>
        );
    }
  };

  const getActionBadge = (action: TradeAction) => {
    if (action === 'STRONG BUY') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1 tabular-nums">
          <TrendingUp className="w-3 h-3" />
          STRONG BUY
        </span>
      );
    }
    if (action === 'BUY') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 inline-flex items-center gap-1 tabular-nums">
          <TrendingUp className="w-3 h-3" />
          BUY
        </span>
      );
    }
    if (action === 'STRONG SHORT') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30 inline-flex items-center gap-1 tabular-nums">
          <TrendingDown className="w-3 h-3" />
          STRONG SHORT
        </span>
      );
    }
    if (action === 'SHORT') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20 inline-flex items-center gap-1 tabular-nums">
          <TrendingDown className="w-3 h-3" />
          SHORT
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/[0.04] text-zinc-400 border border-white/[0.08]">
        HOLD
      </span>
    );
  };

  const getRealTickerDisplay = (symbol: string, yahooSymbol?: string) => {
    const q =
      quotesBySymbol[symbol.toUpperCase()] ??
      (yahooSymbol ? quotesBySymbol[yahooSymbol.toUpperCase()] : undefined);
    if (q?.hasRealQuote && q.price > 0) {
      return {
        hasReal: true,
        priceLabel: `$${q.price.toFixed(2)}`,
        deltaLabel: `${q.changePct >= 0 ? '+' : ''}${q.changePct.toFixed(2)}%`,
        isUp: q.changePct >= 0,
      };
    }
    return {
      hasReal: false,
      priceLabel: 'N/A',
      deltaLabel: 'N/A',
      isUp: true,
    };
  };

  const isBusy = isRefreshing || Boolean(yahooStatus?.loading);

  return (
    <div className="bg-[#0a0a0a] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col h-full">
      {/* Header Bar */}
      <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-white/[0.04] text-indigo-300 border border-white/[0.08] flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-white tracking-tight truncate">
                Market Intelligence Wire
              </h2>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-zinc-400 font-mono tabular-nums whitespace-nowrap">
                {feedNews.length} stories{manualCount > 0 ? ` · ${manualCount} injected` : ''}
              </span>
              {(sortMode === 'volatility' || sortMode === 'impact') && (
                <span className="hidden 2xl:inline text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-400/20 text-indigo-300 whitespace-nowrap">
                  Balanced top 10
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 mt-0.5 truncate">
              Verified Yahoo Finance, CNBC, Financial Times &amp; WSJ feeds balanced across sectors
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onInjectNews && (
            <button
              type="button"
              data-testid="inject-news-button"
              onClick={() => setIsInjectModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 border border-white/[0.1] text-xs font-medium transition-colors shrink-0 cursor-pointer whitespace-nowrap"
              title="Inject custom headline/article text or article URL into NewsPulse feed"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Inject News</span>
            </button>
          )}
          {handleRefreshWireClick && (
            <button
              type="button"
              onClick={handleRefreshWireClick}
              disabled={isBusy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-black text-xs font-medium transition-colors shrink-0 cursor-pointer whitespace-nowrap disabled:opacity-60"
              title="Poll GET /api/news/feeds for latest verified stories"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              <span>Refresh Wire</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter and Sorting Controls */}
      <div className="px-5 py-3 bg-black/40 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex items-center flex-wrap gap-1.5">
          {(
            [
              { id: 'volatility', label: 'Volatility' },
              { id: 'impact', label: 'Impact' },
              { id: 'latest', label: 'Latest' },
              { id: 'buy', label: 'Buy Signals' },
              { id: 'short', label: 'Short Signals' },
            ] as const
          ).map((pill) => {
            const active = sortMode === pill.id;
            const activeStyle =
              pill.id === 'buy'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                : pill.id === 'short'
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/35'
                : 'bg-white text-black border-white font-medium';
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSortMode(pill.id)}
                className={`px-3 py-1 rounded-full text-xs border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? activeStyle
                    : 'bg-white/[0.03] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/[0.16]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center bg-black border border-white/[0.08] rounded-full px-3 py-1">
            <select
              aria-label="Filter news by source"
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value as 'ALL' | NewsFeedProvider)}
              className="bg-transparent text-zinc-300 text-xs outline-none cursor-pointer"
            >
              <option value="ALL" className="bg-[#0a0a0a]">All sources</option>
              <option value="YAHOO_FINANCE_RSS" className="bg-[#0a0a0a]">
                Yahoo ({providerCounts.YAHOO_FINANCE_RSS})
              </option>
              <option value="CNBC_RSS" className="bg-[#0a0a0a]">
                CNBC ({providerCounts.CNBC_RSS})
              </option>
              <option value="FT_RSS" className="bg-[#0a0a0a]">
                FT ({providerCounts.FT_RSS})
              </option>
              <option value="WSJ_RSS" className="bg-[#0a0a0a]">
                WSJ ({providerCounts.WSJ_RSS})
              </option>
              {manualCount > 0 && (
                <option value="MANUAL_INJECTION" className="bg-[#0a0a0a]">
                  Injected ({manualCount})
                </option>
              )}
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-black border border-white/[0.08] rounded-full px-3 py-1">
            <Filter className="w-3 h-3 text-zinc-500" />
            <select
              aria-label="Filter news by sector"
              value={selectedSector}
              onChange={(e) => setSelectedSector(e.target.value)}
              className="bg-transparent text-zinc-300 text-xs outline-none cursor-pointer"
            >
              <option value="ALL" className="bg-[#0a0a0a]">All sectors</option>
              {sectors.map((s) => (
                <option key={s} value={s} className="bg-[#0a0a0a]">
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex-1 sm:w-48">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter ticker or event..."
              className="w-full bg-black border border-white/[0.08] rounded-full pl-8 pr-3 py-1 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-white/25 transition-colors"
            />
          </div>
        </div>
      </div>

      {/* RSS Feed Status Bar */}
      {(yahooStatus?.error || yahooStatus?.statusMessage || yahooStatus?.loading) && (
        <div
          data-testid="yahoo-feed-status"
          className={`px-5 py-2 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] ${
            yahooStatus.error
              ? 'bg-rose-500/10 text-rose-300'
              : 'bg-white/[0.02] text-zinc-400'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {yahooStatus.error ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            ) : yahooStatus.loading ? (
              <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin text-indigo-400" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            )}
            <span className="truncate">
              {yahooStatus.error
                ? yahooStatus.error
                : yahooStatus.loading
                ? 'Polling verified RSS feeds (Yahoo Finance, CNBC, FT, WSJ)...'
                : yahooStatus.statusMessage}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0 font-mono text-[10px] tabular-nums text-zinc-500">
            <span className="hidden md:inline">
              Y! {providerCounts.YAHOO_FINANCE_RSS} · CNBC {providerCounts.CNBC_RSS} · FT {providerCounts.FT_RSS} · WSJ {providerCounts.WSJ_RSS}
            </span>
            {failedFeedCount > 0 && (
              <span
                className="text-amber-300"
                title={yahooStatus.feedStatuses
                  ?.filter((f) => !f.ok)
                  .map((f) => `${f.label}: ${f.error || 'unavailable'}`)
                  .join(' | ')}
              >
                {failedFeedCount} degraded
              </span>
            )}
            {yahooStatus.lastSync && <span>{yahooStatus.lastSync}</span>}
          </div>
        </div>
      )}

      {/* Gemini Fallback / Quota Notice Bar */}
      {geminiNotice && (
        <div
          data-testid="gemini-fallback-notice"
          title={geminiNotice}
          className="px-5 py-2 border-b border-white/[0.06] bg-amber-500/[0.06] text-amber-300 flex items-center gap-2 text-[11px]"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{geminiNotice}</span>
        </div>
      )}

      {/* Manual News Injection Confirmation Banner */}
      {injectFeedbackBanner && (
        <div
          data-testid="manual-inject-banner"
          className="px-5 py-2 bg-indigo-500/10 border-b border-indigo-400/20 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            <span className="truncate">{injectFeedbackBanner}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {sortMode !== 'latest' && (
              <button
                type="button"
                onClick={() => setSortMode('latest')}
                className="text-[11px] font-medium underline text-white cursor-pointer"
              >
                View latest
              </button>
            )}
            <button
              type="button"
              onClick={() => setInjectFeedbackBanner(null)}
              className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Country filter banner if set from World Map */}
      {selectedCountryFilter && (
        <div className="px-5 py-2 bg-indigo-500/[0.06] border-b border-white/[0.06] flex items-center justify-between text-xs text-zinc-300">
          <span>
            Filtering stories for <strong className="text-white font-medium">{selectedCountryFilter}</strong>
          </span>
          {onClearCountryFilter && (
            <button
              type="button"
              onClick={onClearCountryFilter}
              className="text-xs text-indigo-300 hover:text-white underline cursor-pointer"
            >
              Clear filter
            </button>
          )}
        </div>
      )}

      {/* News List Content */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
        {filteredAndSortedNews.length === 0 ? (
          <div className="p-12 text-center text-zinc-500 text-sm space-y-2">
            {yahooStatus?.loading ? (
              <p className="text-zinc-300">Loading verified RSS headlines...</p>
            ) : yahooStatus?.error && feedNews.length === 0 ? (
              <p className="text-rose-400">{yahooStatus.error}</p>
            ) : feedNews.length === 0 ? (
              <p>No stories loaded yet. Click Refresh Wire or Inject News to begin.</p>
            ) : (
              <p>No stories match your current filters.</p>
            )}
          </div>
        ) : (
          filteredAndSortedNews.map((item, idx) => {
            const isExpanded = expandedNewsId === item.id;
            const isManual = isManualNewsItem(item);
            const primaryAffected = item.affectedTickers[0];
            const primarySymbol = (item.targetSymbol || primaryAffected?.symbol || '').toUpperCase();
            const isMacroItem = Boolean(item.isMacroFallback || primaryAffected?.isMacroBenchmark);
            const validUrl = item.url ? sanitizeExternalNewsUrl(item.url) : undefined;
            const rawTrend = item.trendAnalysis;
            const trendTargetSym = (rawTrend?.targetSymbol || '').toUpperCase();
            const trendFeatureSym = (rawTrend?.features?.symbol || '').toUpperCase();
            const trendMatchesPrimary =
              Boolean(rawTrend) &&
              (!primarySymbol ||
                ((!trendTargetSym || trendTargetSym === primarySymbol) &&
                  (!trendFeatureSym || trendFeatureSym === primarySymbol)));
            const trend = trendMatchesPrimary ? rawTrend : undefined;
            const isAnalyzingTrend = Boolean(analyzingArticleIds?.has(item.id));
            const displayVolatility = trend?.volatilityScore ?? item.volatilityScore;
            const primaryQuote = primaryAffected
              ? getRealTickerDisplay(primaryAffected.symbol, primaryAffected.yahooSymbol)
              : null;

            return (
              <article
                key={item.id}
                data-testid={isManual ? `manual-news-card-${item.id}` : `news-card-${item.id}`}
                className="px-5 py-4 hover:bg-white/[0.02] transition-colors"
              >
                {/* Top metadata line */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                      #{idx + 1}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full border font-mono text-[10px] font-medium ${getProviderBadgeClass(
                        item.feedProvider
                      )}`}
                    >
                      {getFeedProviderShortLabel(item.feedProvider)}
                    </span>
                    {item.isPaywalled && (
                      <span
                        className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20 font-mono text-[10px] inline-flex items-center gap-1"
                        title="Subscription required for full article — showing verified RSS headline and snippet only"
                      >
                        <Lock className="w-2.5 h-2.5" />
                        Subscription
                      </span>
                    )}
                    <span className="text-zinc-400 text-xs">{item.source}</span>
                    <span className="text-white/15">·</span>
                    <span className="text-zinc-500 font-mono text-[11px] flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" /> {item.timestamp}
                    </span>
                    {item.urgency === 'BREAKING' && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/25 font-medium text-[10px]">
                        Breaking
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-zinc-300 bg-white/[0.04] px-2.5 py-0.5 rounded-full border border-white/[0.08]">
                      <Zap className="w-3 h-3 text-indigo-400" />
                      Vol {Math.round(displayVolatility)}%
                    </span>

                    {getImpactBadge(item.impact)}

                    {isManual && onRemoveManualNews && (
                      <button
                        type="button"
                        onClick={() => void onRemoveManualNews(item.id)}
                        aria-label="Remove injected article"
                        title="Remove injected article"
                        className="p-1.5 rounded-full bg-white/[0.04] hover:bg-rose-500/15 text-zinc-400 hover:text-rose-300 border border-white/[0.08] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Headline, Summary, Trend Strip, and Signal Block */}
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <h3
                      onClick={() => setExpandedNewsId(isExpanded ? null : item.id)}
                      className="text-[15px] font-semibold text-white hover:text-indigo-300 cursor-pointer transition-colors leading-snug tracking-tight"
                    >
                      {item.headline}
                    </h3>
                    <p className="text-[13px] text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                      {item.summary}
                    </p>

                    {/* Per-Article Time Series + AI Trend Analysis Summary Strip */}
                    {trend ? (
                      <div
                        data-testid={`article-trend-${item.id}`}
                        className="mt-3 p-3 rounded-xl bg-white/[0.025] border border-white/[0.06] text-[11px] space-y-1.5 tabular-nums"
                      >
                        <div className="flex flex-wrap items-center gap-2 font-mono">
                          <span className="inline-flex items-center gap-1 text-zinc-400 font-medium">
                            <Activity className="w-3 h-3 text-indigo-400" />
                            Trend
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                              trend.marketTrend === 'BULLISH'
                                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                                : trend.marketTrend === 'BEARISH'
                                ? 'bg-rose-500/10 text-rose-300 border-rose-500/20'
                                : 'bg-white/[0.04] text-zinc-300 border-white/[0.08]'
                            }`}
                          >
                            {trend.marketTrend}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                              trend.timeSeriesAlignment === 'ALIGNED'
                                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                                : trend.timeSeriesAlignment === 'DIVERGENT'
                                ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                                : 'bg-white/[0.04] text-zinc-400 border-white/[0.08]'
                            }`}
                          >
                            TS: {trend.timeSeriesAlignment}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-white/[0.04] text-zinc-400 border border-white/[0.08]">
                            {trend.catalystType}
                          </span>
                          {trend.features && (
                            <span className="flex items-center gap-3 text-zinc-500">
                              <span>
                                RET{' '}
                                <strong
                                  className={
                                    trend.features.recentReturnPct >= 0
                                      ? 'text-emerald-400'
                                      : 'text-rose-400'
                                  }
                                >
                                  {trend.features.recentReturnPct >= 0 ? '+' : ''}
                                  {trend.features.recentReturnPct.toFixed(2)}%
                                </strong>
                              </span>
                              <span>
                                SMA20Δ{' '}
                                <strong
                                  className={
                                    trend.features.priceVsSma20Pct >= 0
                                      ? 'text-emerald-400'
                                      : 'text-rose-400'
                                  }
                                >
                                  {trend.features.priceVsSma20Pct >= 0 ? '+' : ''}
                                  {trend.features.priceVsSma20Pct.toFixed(2)}%
                                </strong>
                              </span>
                              <span>
                                RVOL <strong className="text-zinc-200">{trend.features.realizedVolatilityPct.toFixed(1)}%</strong>
                              </span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">{trend.rationale}</p>
                      </div>
                    ) : isAnalyzingTrend ? (
                      <div className="mt-2.5 text-[11px] font-mono text-indigo-300">
                        Computing time-series trend &amp; catalyst alignment...
                      </div>
                    ) : null}

                    {/* Direct Article Link */}
                    <div className="mt-3 flex items-center gap-2">
                      {validUrl ? (
                        <a
                          href={validUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 hover:text-white border border-white/[0.08] text-[11px] font-medium transition-colors"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span>{getFeedProviderActionLabel(item)}</span>
                        </a>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.02] text-zinc-500 border border-white/[0.06] text-[11px]"
                          title={
                            isManual
                              ? 'Manual injection provided without external article URL'
                              : 'RSS entry contained no valid http/https article URL'
                          }
                        >
                          <Link2Off className="w-3 h-3 shrink-0" />
                          <span>No link</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action & Clickable Target Block */}
                  <div className="shrink-0 flex items-center md:flex-col md:items-end gap-2 tabular-nums">
                    {getActionBadge(item.primaryAction)}
                    {primaryAffected && primaryQuote && (
                      <div className="flex flex-col md:items-end gap-1">
                        <button
                          type="button"
                          data-testid={`signal-target-${primaryAffected.symbol}`}
                          onClick={() => (onOpenChart ?? onSelectStock)(primaryAffected.symbol)}
                          title={
                            !primaryQuote.hasReal && primaryAffected.isExternal
                              ? `External ticker not in 561-ticker master list — click to look up quote/chart`
                              : isMacroItem
                              ? `Macro benchmark for ${item.primarySector} — click to open chart`
                              : `Open ${primaryAffected.symbol} chart`
                          }
                          className="text-xs font-mono inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-transparent hover:border-white/[0.14] hover:bg-white/[0.06] text-zinc-400 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="text-zinc-500">Target:</span>
                          <span className="font-semibold text-white underline decoration-white/30 underline-offset-2">
                            {primaryAffected.symbol}
                          </span>
                          <span
                            className={
                              !primaryQuote.hasReal
                                ? 'text-zinc-500'
                                : primaryQuote.isUp
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }
                          >
                            {primaryQuote.hasReal
                              ? primaryQuote.deltaLabel
                              : primaryAffected.isExternal
                              ? 'Unquoted'
                              : primaryQuote.deltaLabel}
                          </span>
                        </button>
                        {!primaryQuote.hasReal && primaryAffected.isExternal ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/20"
                            title="Extracted directly from article text — not in the 561-ticker master list"
                          >
                            External · Unquoted
                          </span>
                        ) : isMacroItem ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-indigo-500/10 text-indigo-300 border border-indigo-500/20"
                            title="No specific company named — mapped to macro/index benchmark"
                          >
                            Macro
                          </span>
                        ) : primaryAffected.isExternal ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/[0.05] text-zinc-300 border border-white/[0.1]"
                            title="Extracted directly from article text — live quote fetched externally"
                          >
                            External
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Sector & Tickers Row */}
                <div className="mt-3 pt-3 border-t border-white/[0.05] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="px-2.5 py-0.5 rounded-full bg-white/[0.04] text-zinc-300 text-[11px] border border-white/[0.08]">
                      {item.primarySector}
                    </span>

                    {item.affectedTickers.map((t) => {
                      const qDisplay = getRealTickerDisplay(t.symbol, t.yahooSymbol);
                      return (
                        <button
                          key={t.symbol}
                          type="button"
                          onClick={() => onSelectStock(t.symbol)}
                          className={`px-2 py-0.5 rounded-full font-mono text-[11px] border transition-colors cursor-pointer tabular-nums inline-flex items-center gap-1 ${
                            !qDisplay.hasReal
                              ? 'bg-white/[0.03] text-zinc-400 border-white/[0.08] hover:border-white/20'
                              : qDisplay.isUp
                              ? 'bg-emerald-500/[0.08] text-emerald-300 border-emerald-500/20 hover:bg-emerald-500/15'
                              : 'bg-rose-500/[0.08] text-rose-300 border-rose-500/20 hover:bg-rose-500/15'
                          }`}
                          title={`${t.name}${t.isExternal ? ' (External)' : t.isMacroBenchmark ? ' (Macro Benchmark)' : ''} — Real Market Delta: ${qDisplay.deltaLabel}`}
                        >
                          <span>{t.symbol}</span>
                          <span>{qDisplay.deltaLabel}</span>
                          {t.isExternal && (
                            <span className="text-[9px] text-amber-300/80 uppercase">Ext</span>
                          )}
                          {!t.isExternal && t.isMacroBenchmark && (
                            <span className="text-[9px] text-indigo-300/80 uppercase">Macro</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedNewsId(isExpanded ? null : item.id)}
                    className="text-[11px] font-medium text-zinc-400 hover:text-white flex items-center gap-1 ml-auto cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <span>{isExpanded ? 'Hide analysis' : 'Quant breakdown'}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Expanded Algorithmic & Time-Series Analysis Drawer */}
                {isExpanded && (
                  <div className="mt-4 p-4 bg-[#111111] border border-white/[0.08] rounded-xl text-xs space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="bg-black/50 p-3.5 rounded-xl border border-white/[0.06] tabular-nums">
                        <span className="text-[11px] text-zinc-500 block">Predicted Volatility</span>
                        <div className="flex items-baseline gap-2 mt-1">
                          <span className="text-xl font-mono font-semibold text-white">
                            {Math.round(displayVolatility)} / 100
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {trend?.features?.volatilityRegime || 'QUANT'}
                          </span>
                        </div>
                        <div className="w-full bg-white/[0.08] h-1 rounded-full mt-2.5 overflow-hidden">
                          <div
                            className="bg-indigo-400 h-full rounded-full"
                            style={{ width: `${Math.min(100, displayVolatility)}%` }}
                          />
                        </div>
                      </div>

                      <div className="bg-black/50 p-3.5 rounded-xl border border-white/[0.06] tabular-nums">
                        <span className="text-[11px] text-zinc-500 block">Trend &amp; Alignment</span>
                        <div className="flex items-baseline gap-2 mt-1">
                          <span
                            className={`text-base font-mono font-semibold ${
                              trend?.marketTrend === 'BULLISH'
                                ? 'text-emerald-400'
                                : trend?.marketTrend === 'BEARISH'
                                ? 'text-rose-400'
                                : 'text-white'
                            }`}
                          >
                            {trend?.marketTrend || 'PENDING'}
                          </span>
                          <span className="text-[11px] font-mono text-indigo-300">
                            {trend?.timeSeriesAlignment || 'N/A'}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-500 block mt-1">
                          {trend?.features
                            ? `SMA20 $${trend.features.sma20.toFixed(2)} · RNG ${trend.features.rangePositionPct.toFixed(0)}%`
                            : `VIX Corr: ${item.vixCorrelation >= 0 ? `+${item.vixCorrelation}` : item.vixCorrelation}`}
                        </span>
                      </div>

                      <div className="bg-black/50 p-3.5 rounded-xl border border-white/[0.06] tabular-nums">
                        <span className="text-[11px] text-zinc-500 block">Confidence &amp; Stop-Loss</span>
                        <div className="mt-1 text-base font-mono font-semibold text-white">
                          {trend ? `${Math.round(trend.confidence)}% conf` : item.recommendedHorizon}
                        </div>
                        <div className="text-[11px] font-mono text-amber-300 mt-1">
                          Stop-Loss: -{item.stopLossPct}%
                        </div>
                      </div>
                    </div>

                    {trend?.rationale && (
                      <div className="p-3.5 bg-black/50 rounded-xl border border-white/[0.06] text-xs text-zinc-300 leading-relaxed">
                        <span className="text-white font-medium block mb-1">
                          Rationale ({trend.headlineSentiment} · {trend.catalystType})
                        </span>
                        {trend.rationale}
                      </div>
                    )}

                    <div>
                      <h4 className="text-xs font-medium text-zinc-400 mb-2.5 flex items-center gap-1.5">
                        <Target className="w-3.5 h-3.5 text-indigo-400" />
                        Affected Equities
                      </h4>

                      <div className="space-y-2">
                        {item.affectedTickers.map((ticker) => {
                          const qDisplay = getRealTickerDisplay(ticker.symbol, ticker.yahooSymbol);
                          return (
                            <div
                              key={ticker.symbol}
                              className="bg-black/50 px-3.5 py-2.5 rounded-xl border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2 tabular-nums"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onSelectStock(ticker.symbol)}
                                  className="font-mono font-semibold text-sm text-white hover:text-indigo-300 cursor-pointer"
                                >
                                  {ticker.symbol}
                                </button>
                                <span className="text-zinc-400 text-xs">{ticker.name}</span>
                                <span className="text-[11px] text-zinc-600">{ticker.exchange}</span>
                                {ticker.isExternal && (
                                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                    External
                                  </span>
                                )}
                                {!ticker.isExternal && ticker.isMacroBenchmark && (
                                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                                    Macro
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-3">
                                <span className="text-zinc-400 font-mono text-xs">
                                  {qDisplay.priceLabel}
                                </span>
                                {getActionBadge(ticker.action)}
                                <div className="text-right font-mono min-w-[68px]">
                                  <span
                                    className={`font-medium text-xs ${
                                      !qDisplay.hasReal
                                        ? 'text-zinc-500'
                                        : qDisplay.isUp
                                        ? 'text-emerald-400'
                                        : 'text-rose-400'
                                    }`}
                                  >
                                    {qDisplay.deltaLabel}
                                  </span>
                                  <span className="text-[10px] text-zinc-500 block">
                                    {ticker.confidence}% conf
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {onInjectNews && (
        <InjectNewsModal
          isOpen={isInjectModalOpen}
          onClose={() => setIsInjectModalOpen(false)}
          onSubmit={onInjectNews}
          onSuccess={(result) => {
            if (result.item) {
              setSelectedSector('ALL');
              setSelectedSource('ALL');
              setSearchQuery('');
              setExpandedNewsId(result.item.id);
              setInjectFeedbackBanner(
                result.extractionMessage ||
                  `Injected "${result.item.headline}" (VOL ${Math.round(
                    result.item.trendAnalysis?.volatilityScore ?? result.item.volatilityScore
                  )}%).`
              );
            }
          }}
        />
      )}
    </div>
  );
};
