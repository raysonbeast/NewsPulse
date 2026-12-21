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
  ArrowUpDown,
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
        return 'bg-[#0ea5e9]/15 text-[#38bdf8] border-[#0ea5e9]/45';
      case 'FT_RSS':
        return 'bg-[#fcd5b5]/15 text-[#f4c095] border-[#f4c095]/45';
      case 'WSJ_RSS':
        return 'bg-[#e2e8f0]/15 text-[#e2e8f0] border-[#94a3b8]/45';
      case 'MANUAL_INJECTION':
        return 'bg-[#ff9900]/20 text-[#ffb000] border-[#ff9900]/60';
      case 'YAHOO_FINANCE_RSS':
      default:
        return 'bg-[#8b5cf6]/15 text-[#c4b5fd] border-[#8b5cf6]/45';
    }
  };

  const handleRefreshWireClick = onRefreshWireOnly ?? onRefreshAll;

  const getImpactBadge = (impact: MarketImpact) => {
    switch (impact) {
      case 'CRITICAL':
        return (
          <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold bg-[#ff3b30]/15 text-[#ff3b30] border border-[#ff3b30]/50 flex items-center gap-1 tabular-nums">
            CRITICAL IMPACT
          </span>
        );
      case 'HIGH':
        return (
          <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold bg-[#facc15]/15 text-[#facc15] border border-[#facc15]/50 flex items-center gap-1 tabular-nums">
            HIGH IMPACT
          </span>
        );
      case 'MEDIUM':
        return (
          <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold bg-[#38bdf8]/15 text-[#38bdf8] border border-[#38bdf8]/40 tabular-nums">
            MEDIUM IMPACT
          </span>
        );
      case 'LOW':
      default:
        return (
          <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold bg-[#14181f] text-gray-400 border border-[#262c36] tabular-nums">
            LOW IMPACT
          </span>
        );
    }
  };

  const getActionBadge = (action: TradeAction) => {
    if (action === 'STRONG BUY') {
      return (
        <span className="px-2 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#00c805] text-black flex items-center gap-1 tabular-nums">
          <TrendingUp className="w-3.5 h-3.5" />
          STRONG BUY
        </span>
      );
    }
    if (action === 'BUY') {
      return (
        <span className="px-2 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#00c805]/15 text-[#22c55e] border border-[#00c805]/50 flex items-center gap-1 tabular-nums">
          <TrendingUp className="w-3.5 h-3.5" />
          BUY
        </span>
      );
    }
    if (action === 'STRONG SHORT') {
      return (
        <span className="px-2 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#ff3b30] text-white flex items-center gap-1 tabular-nums">
          <TrendingDown className="w-3.5 h-3.5" />
          STRONG SHORT
        </span>
      );
    }
    if (action === 'SHORT') {
      return (
        <span className="px-2 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#ff3b30]/15 text-[#ef4444] border border-[#ff3b30]/50 flex items-center gap-1 tabular-nums">
          <TrendingDown className="w-3.5 h-3.5" />
          SHORT
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#14181f] text-gray-300 border border-[#262c36]">
        HOLD
      </span>
    );
  };

  const getRealTickerDisplay = (symbol: string) => {
    const q = quotesBySymbol[symbol.toUpperCase()];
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
    <div className="bg-[#0f1216] border border-[#262c36] rounded-[2px] overflow-hidden flex flex-col h-full">
      {/* Header Bar */}
      <div className="px-3 py-2 border-b border-[#262c36] bg-[#08090a] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-[2px] bg-[#ff9900]/10 text-[#ff9900] border border-[#ff9900]/40 shrink-0">
            <Flame className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs sm:text-sm font-bold text-[#ff9900] uppercase tracking-wider">
                Algorithmic Volatility &amp; News Intelligence
              </h2>
              <span className="text-[10px] px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[#38bdf8] font-semibold whitespace-nowrap">
                VERIFIED RSS · BALANCED
              </span>
              {(sortMode === 'volatility' || sortMode === 'impact') && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[#22c55e] font-mono font-semibold whitespace-nowrap">
                  MAX 2/SECTOR TOP 10
                </span>
              )}
              <span className="text-[10px] px-1.5 py-0.5 rounded-[2px] bg-[#14181f] border border-[#262c36] text-[#ffb000] font-mono tabular-nums font-semibold whitespace-nowrap">
                {feedNews.length} STORIES{manualCount > 0 ? ` (${manualCount} INJECTED)` : ''}
              </span>
            </div>
            <p className="text-[11px] text-gray-400">
              Verified Yahoo Finance, CNBC, Financial Times &amp; WSJ RSS feeds balanced across sectors (paywalled items show headline, snippet &amp; direct link)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {onInjectNews && (
            <button
              type="button"
              data-testid="inject-news-button"
              onClick={() => setIsInjectModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#14181f] hover:bg-[#1a2029] text-[#ff9900] border border-[#ff9900]/70 hover:border-[#ffb000] font-bold text-[11px] transition-colors shrink-0 cursor-pointer whitespace-nowrap"
              title="Inject custom headline/article text or article URL into NewsPulse feed"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>INJECT NEWS</span>
            </button>
          )}
          {handleRefreshWireClick && (
            <button
              type="button"
              onClick={handleRefreshWireClick}
              disabled={isBusy}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#ff9900] hover:bg-[#ffb000] text-black font-bold text-[11px] transition-colors shrink-0 cursor-pointer whitespace-nowrap disabled:opacity-60"
              title="Poll GET /api/news/feeds for latest verified Yahoo Finance, CNBC, FT, and WSJ stories"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              <span>REFRESH WIRE</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter and Sorting Controls */}
      <div className="px-3 py-2 bg-[#08090a] border-b border-[#262c36] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center flex-wrap sm:flex-nowrap gap-1 pb-0.5 sm:pb-0">
          <span className="text-gray-500 text-[10px] font-bold tracking-wider mr-1 flex items-center gap-1">
            <ArrowUpDown className="w-3 h-3 text-[#ff9900]" /> SORT:
          </span>
          <button
            onClick={() => setSortMode('volatility')}
            className={`px-2 py-1 rounded-[2px] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              sortMode === 'volatility'
                ? 'bg-[#ff9900] text-black font-bold border border-[#ff9900]'
                : 'bg-[#14181f] text-gray-300 hover:text-white border border-[#262c36]'
            }`}
          >
            VOLATILITY INDEX
          </button>
          <button
            onClick={() => setSortMode('impact')}
            className={`px-2 py-1 rounded-[2px] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              sortMode === 'impact'
                ? 'bg-[#ff9900] text-black font-bold border border-[#ff9900]'
                : 'bg-[#14181f] text-gray-300 hover:text-white border border-[#262c36]'
            }`}
          >
            MARKET IMPACT
          </button>
          <button
            onClick={() => setSortMode('latest')}
            className={`px-2 py-1 rounded-[2px] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              sortMode === 'latest'
                ? 'bg-[#ff9900] text-black font-bold border border-[#ff9900]'
                : 'bg-[#14181f] text-gray-300 hover:text-white border border-[#262c36]'
            }`}
          >
            LATEST
          </button>
          <button
            onClick={() => setSortMode('buy')}
            className={`px-2 py-1 rounded-[2px] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              sortMode === 'buy'
                ? 'bg-[#00c805] text-black font-bold border border-[#00c805]'
                : 'bg-[#14181f] text-gray-300 hover:text-white border border-[#262c36]'
            }`}
          >
            BUY SIGNALS
          </button>
          <button
            onClick={() => setSortMode('short')}
            className={`px-2 py-1 rounded-[2px] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              sortMode === 'short'
                ? 'bg-[#ff3b30] text-white font-bold border border-[#ff3b30]'
                : 'bg-[#14181f] text-gray-300 hover:text-white border border-[#262c36]'
            }`}
          >
            SHORT SIGNALS
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <div className="flex items-center gap-1 bg-[#000000] border border-[#262c36] rounded-[2px] px-2 py-1">
            <select
              aria-label="Filter news by source"
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value as 'ALL' | NewsFeedProvider)}
              className="bg-transparent text-gray-200 text-[11px] outline-none cursor-pointer"
            >
              <option value="ALL" className="bg-[#0f1216] text-gray-200">
                ALL SOURCES
              </option>
              <option value="YAHOO_FINANCE_RSS" className="bg-[#0f1216] text-gray-200">
                YAHOO ({providerCounts.YAHOO_FINANCE_RSS})
              </option>
              <option value="CNBC_RSS" className="bg-[#0f1216] text-gray-200">
                CNBC ({providerCounts.CNBC_RSS})
              </option>
              <option value="FT_RSS" className="bg-[#0f1216] text-gray-200">
                FT ({providerCounts.FT_RSS})
              </option>
              <option value="WSJ_RSS" className="bg-[#0f1216] text-gray-200">
                WSJ ({providerCounts.WSJ_RSS})
              </option>
              {manualCount > 0 && (
                <option value="MANUAL_INJECTION" className="bg-[#0f1216] text-gray-200">
                  INJECTED ({manualCount})
                </option>
              )}
            </select>
          </div>

          <div className="flex items-center gap-1 bg-[#000000] border border-[#262c36] rounded-[2px] px-2 py-1">
            <Filter className="w-3 h-3 text-[#4ea8de]" />
            <select
              aria-label="Filter news by sector"
              value={selectedSector}
              onChange={(e) => setSelectedSector(e.target.value)}
              className="bg-transparent text-gray-200 text-[11px] outline-none cursor-pointer"
            >
              <option value="ALL">ALL SECTORS</option>
              {sectors.map((s) => (
                <option key={s} value={s} className="bg-[#0f1216] text-gray-200">
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex-1 sm:w-44">
            <Search className="w-3 h-3 text-gray-500 absolute left-2 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticker / event..."
              className="w-full bg-[#000000] border border-[#262c36] rounded-[2px] pl-7 pr-2 py-1 text-[11px] text-gray-100 placeholder:text-gray-500 outline-none focus:border-[#ff9900]"
            />
          </div>
        </div>
      </div>

      {/* Yahoo RSS Feed Status Bar */}
      {(yahooStatus?.error || yahooStatus?.statusMessage || yahooStatus?.loading) && (
        <div
          data-testid="yahoo-feed-status"
          className={`px-3 py-1.5 border-b border-[#262c36] flex flex-wrap items-center justify-between gap-2 text-[11px] ${
            yahooStatus.error
              ? 'bg-[#ff3b30]/10 text-[#ff3b30]'
              : yahooStatus.loading
              ? 'bg-[#14181f] text-[#ffb000]'
              : 'bg-[#14181f] text-gray-300'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {yahooStatus.error ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#ff3b30]" />
            ) : yahooStatus.loading ? (
              <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin text-[#ff9900]" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#22c55e]" />
            )}
            <span className="truncate">
              {yahooStatus.error
                ? yahooStatus.error
                : yahooStatus.loading
                ? 'Polling verified RSS feeds (Yahoo Finance, CNBC, FT, WSJ)...'
                : yahooStatus.statusMessage}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0 font-mono text-[10px] tabular-nums">
            <span className="hidden md:inline text-gray-400">
              YAHOO: {providerCounts.YAHOO_FINANCE_RSS} · CNBC: {providerCounts.CNBC_RSS} · FT:{' '}
              {providerCounts.FT_RSS} · WSJ: {providerCounts.WSJ_RSS}
            </span>
            {failedFeedCount > 0 && (
              <span
                className="text-[#facc15] font-semibold"
                title={yahooStatus.feedStatuses
                  ?.filter((f) => !f.ok)
                  .map((f) => `${f.label}: ${f.error || 'unavailable'}`)
                  .join(' | ')}
              >
                {failedFeedCount} FEED{failedFeedCount === 1 ? '' : 'S'} DEGRADED
              </span>
            )}
            {yahooStatus.lastSync && (
              <span className="text-gray-400">SYNCED: {yahooStatus.lastSync}</span>
            )}
          </div>
        </div>
      )}

      {/* Gemini Fallback / Quota Notice Bar */}
      {geminiNotice && (
        <div
          data-testid="gemini-fallback-notice"
          title={geminiNotice}
          className="px-3 py-1 border-b border-[#262c36] bg-[#facc15]/10 text-[#facc15] flex items-center gap-1.5 text-[10px] font-mono"
        >
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span className="truncate">{geminiNotice}</span>
        </div>
      )}

      {/* Manual News Injection Confirmation Banner */}
      {injectFeedbackBanner && (
        <div
          data-testid="manual-inject-banner"
          className="px-3 py-1.5 bg-[#ff9900]/10 border-b border-[#ff9900]/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#ffb000]"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#22c55e]" />
            <span className="truncate">{injectFeedbackBanner}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {sortMode !== 'latest' && (
              <button
                type="button"
                onClick={() => setSortMode('latest')}
                className="text-[10px] font-bold underline text-[#38bdf8] hover:text-white cursor-pointer"
              >
                VIEW LATEST FIRST
              </button>
            )}
            <button
              type="button"
              onClick={() => setInjectFeedbackBanner(null)}
              className="text-[10px] text-gray-400 hover:text-white cursor-pointer"
            >
              DISMISS
            </button>
          </div>
        </div>
      )}

      {/* Country filter banner if set from World Map */}
      {selectedCountryFilter && (
        <div className="px-3 py-1.5 bg-[#14181f] border-b border-[#262c36] flex items-center justify-between text-xs text-[#38bdf8]">
          <span>
            Filtering feed stories for:{' '}
            <strong className="text-[#ff9900]">{selectedCountryFilter}</strong>
          </span>
          {onClearCountryFilter && (
            <button
              onClick={onClearCountryFilter}
              className="text-[11px] underline text-[#38bdf8] hover:text-white cursor-pointer"
            >
              Clear Filter
            </button>
          )}
        </div>
      )}

      {/* News List Content */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#262c36]">
        {filteredAndSortedNews.length === 0 ? (
          <div className="p-8 text-center text-gray-400 text-xs space-y-2">
            {yahooStatus?.loading ? (
              <p className="text-[#ffb000] font-semibold">
                Loading verified RSS headlines (Yahoo Finance, CNBC, FT, WSJ)...
              </p>
            ) : yahooStatus?.error && feedNews.length === 0 ? (
              <p className="text-[#ff3b30] font-semibold">{yahooStatus.error}</p>
            ) : feedNews.length === 0 ? (
              <p>No stories loaded yet. Click REFRESH WIRE or INJECT NEWS to analyze breaking copy.</p>
            ) : (
              <p>No stories match the current filter criteria.</p>
            )}
          </div>
        ) : (
          filteredAndSortedNews.map((item, idx) => {
            const isExpanded = expandedNewsId === item.id;
            const isManual = isManualNewsItem(item);
            const primaryAffected = item.affectedTickers[0];
            const validUrl = item.url ? sanitizeExternalNewsUrl(item.url) : undefined;
            const trend = item.trendAnalysis;
            const isAnalyzingTrend = Boolean(analyzingArticleIds?.has(item.id));
            const displayVolatility = trend?.volatilityScore ?? item.volatilityScore;
            const primaryQuote = primaryAffected
              ? getRealTickerDisplay(primaryAffected.symbol)
              : null;

            return (
              <div
                key={item.id}
                data-testid={isManual ? `manual-news-card-${item.id}` : `news-card-${item.id}`}
                className="px-3 py-2.5 hover:bg-[#14181f] transition-colors group"
              >
                {/* Top metadata line */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono font-bold text-[#ffb000] bg-[#ff9900]/10 px-1.5 py-0.5 rounded-[2px] border border-[#ff9900]/30 tabular-nums">
                      RANK #{idx + 1}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-[2px] border font-mono font-bold text-[9px] tracking-wider ${getProviderBadgeClass(
                        item.feedProvider
                      )}`}
                    >
                      {getFeedProviderShortLabel(item.feedProvider)}
                    </span>
                    {item.isPaywalled && (
                      <span
                        className="px-1.5 py-0.5 rounded-[2px] bg-[#facc15]/10 text-[#facc15] border border-[#facc15]/40 font-mono font-bold text-[9px] inline-flex items-center gap-0.5"
                        title="Subscription required for full article — showing verified RSS headline and snippet only"
                      >
                        <Lock className="w-2.5 h-2.5" />
                        SUBSCRIPTION
                      </span>
                    )}
                    <span className="text-gray-300 font-semibold text-[11px]">{item.source}</span>
                    <span className="text-[#262c36]">|</span>
                    <span className="text-gray-400 font-mono text-[11px] flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3 text-[#4ea8de]" /> {item.timestamp}
                    </span>
                    {item.urgency === 'BREAKING' && (
                      <span className="px-1.5 py-0.2 rounded-[2px] bg-[#ff3b30]/15 text-[#ff3b30] border border-[#ff3b30]/50 font-bold text-[9px]">
                        BREAKING
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="flex items-center gap-1 bg-[#14181f] px-2 py-0.5 rounded-[2px] border border-[#262c36] tabular-nums">
                      <Zap className="w-3 h-3 text-[#ff9900]" />
                      <span className="text-[10px] text-gray-400 font-semibold">VOL:</span>
                      <span className="text-xs font-mono font-bold text-[#ffb000]">
                        {Math.round(displayVolatility)}%
                      </span>
                    </div>

                    {getImpactBadge(item.impact)}

                    {isManual && onRemoveManualNews && (
                      <button
                        type="button"
                        onClick={() => void onRemoveManualNews(item.id)}
                        aria-label="Remove injected article"
                        title="Remove injected article"
                        className="p-1 rounded-[2px] bg-[#14181f] hover:bg-[#ff3b30]/20 text-gray-400 hover:text-[#ff3b30] border border-[#262c36] hover:border-[#ff3b30]/50 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Headline, Direct External Link, Time-Series Trend Row, and Signal Block */}
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <h3
                      onClick={() => setExpandedNewsId(isExpanded ? null : item.id)}
                      className="text-[13px] font-semibold text-gray-100 hover:text-[#ffb000] cursor-pointer transition-colors leading-snug"
                    >
                      {item.headline}
                    </h3>
                    <p className="text-xs text-gray-400 mt-0.5 line-clamp-2 leading-relaxed">
                      {item.summary}
                    </p>

                    {/* Per-Article Time Series + AI Trend Analysis Summary Strip */}
                    {trend ? (
                      <div
                        data-testid={`article-trend-${item.id}`}
                        className="mt-1.5 p-1.5 rounded-[2px] bg-[#08090a] border border-[#262c36] text-[10px] space-y-1 tabular-nums"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 font-mono">
                          <span className="flex items-center gap-1 text-[#ffb000] font-bold">
                            <Activity className="w-3 h-3" />
                            TREND:
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-[2px] font-bold border ${
                              trend.marketTrend === 'BULLISH'
                                ? 'bg-[#00c805]/15 text-[#22c55e] border-[#00c805]/40'
                                : trend.marketTrend === 'BEARISH'
                                ? 'bg-[#ff3b30]/15 text-[#ef4444] border-[#ff3b30]/40'
                                : 'bg-[#14181f] text-gray-300 border-[#262c36]'
                            }`}
                          >
                            {trend.marketTrend}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-[2px] font-bold border ${
                              trend.timeSeriesAlignment === 'ALIGNED'
                                ? 'bg-[#00c805]/15 text-[#22c55e] border-[#00c805]/40'
                                : trend.timeSeriesAlignment === 'DIVERGENT'
                                ? 'bg-[#facc15]/15 text-[#facc15] border-[#facc15]/40'
                                : 'bg-[#14181f] text-gray-300 border-[#262c36]'
                            }`}
                          >
                            TS: {trend.timeSeriesAlignment}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] text-[#38bdf8] border border-[#262c36]">
                            {trend.catalystType}
                          </span>
                          {trend.features && (
                            <>
                              <span className="text-gray-400">
                                RET:{' '}
                                <strong
                                  className={
                                    trend.features.recentReturnPct >= 0
                                      ? 'text-[#22c55e]'
                                      : 'text-[#ef4444]'
                                  }
                                >
                                  {trend.features.recentReturnPct >= 0 ? '+' : ''}
                                  {trend.features.recentReturnPct.toFixed(2)}%
                                </strong>
                              </span>
                              <span className="text-gray-400">
                                SMA20Δ:{' '}
                                <strong
                                  className={
                                    trend.features.priceVsSma20Pct >= 0
                                      ? 'text-[#22c55e]'
                                      : 'text-[#ef4444]'
                                  }
                                >
                                  {trend.features.priceVsSma20Pct >= 0 ? '+' : ''}
                                  {trend.features.priceVsSma20Pct.toFixed(2)}%
                                </strong>
                              </span>
                              <span className="text-gray-400">
                                RVOL:{' '}
                                <strong className="text-gray-200">
                                  {trend.features.realizedVolatilityPct.toFixed(1)}%
                                </strong>
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-300 leading-snug">{trend.rationale}</p>
                      </div>
                    ) : isAnalyzingTrend ? (
                      <div className="mt-1.5 text-[10px] font-mono text-[#ffb000]">
                        Computing time-series trend &amp; catalyst alignment...
                      </div>
                    ) : null}

                    {/* Prominent Clickable Article Link or explicit NO LINK indicator */}
                    <div className="mt-1.5 flex items-center gap-2">
                      {validUrl ? (
                        <a
                          href={validUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] bg-[#38bdf8]/10 hover:bg-[#38bdf8]/20 text-[#38bdf8] hover:text-[#ffb000] border border-[#38bdf8]/40 hover:border-[#ff9900] text-[10px] font-bold transition-colors"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span>{getFeedProviderActionLabel(item)}</span>
                        </a>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#14181f] text-gray-500 border border-[#262c36] text-[10px] font-mono font-semibold"
                          title={
                            isManual
                              ? 'Manual injection provided without external article URL'
                              : 'RSS entry contained no valid http/https article URL'
                          }
                        >
                          <Link2Off className="w-3 h-3 shrink-0" />
                          <span>NO LINK</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Algorithmic Decision Block */}
                  <div className="shrink-0 flex items-center md:flex-col md:items-end gap-1.5 tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-gray-500">ACTION:</span>
                      {getActionBadge(item.primaryAction)}
                    </div>
                    {primaryAffected && primaryQuote && (
                      <button
                        type="button"
                        data-testid={`signal-target-${primaryAffected.symbol}`}
                        onClick={() => (onOpenChart ?? onSelectStock)(primaryAffected.symbol)}
                        title={`Open ${primaryAffected.symbol} in STK CHARTS <GO>`}
                        className="text-[11px] font-mono inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] border border-transparent hover:border-[#ff9900]/60 hover:bg-[#ff9900]/10 text-gray-300 hover:text-[#ffb000] transition-colors cursor-pointer group/target"
                      >
                        <span className="text-gray-500 group-hover/target:text-[#ffb000]/80 transition-colors">
                          TARGET:
                        </span>
                        <span className="font-bold text-[#ffb000] underline decoration-[#ffb000]/40 underline-offset-2 group-hover/target:decoration-[#ffb000]">
                          {primaryAffected.symbol}
                        </span>
                        <span
                          className={`font-bold ${
                            !primaryQuote.hasReal
                              ? 'text-gray-500'
                              : primaryQuote.isUp
                              ? 'text-[#22c55e]'
                              : 'text-[#ef4444]'
                          }`}
                        >
                          ({primaryQuote.deltaLabel})
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Quick affected companies ribbon */}
                <div className="mt-2 pt-1.5 border-t border-[#1c212b] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-gray-500 text-[10px] font-semibold">SECTOR:</span>
                    <span className="px-1.5 py-0.5 rounded-[2px] bg-[#14181f] text-[#4ea8de] text-[10px] font-medium border border-[#262c36]">
                      {item.primarySector}
                    </span>

                    <span className="text-[#262c36] mx-0.5">|</span>
                    <span className="text-gray-500 text-[10px] font-semibold">TICKERS:</span>
                    {item.affectedTickers.map((t) => {
                      const qDisplay = getRealTickerDisplay(t.symbol);
                      return (
                        <button
                          key={t.symbol}
                          onClick={() => onSelectStock(t.symbol)}
                          className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[10px] font-bold border transition-colors cursor-pointer tabular-nums ${
                            !qDisplay.hasReal
                              ? 'bg-[#14181f] text-gray-300 border-[#262c36] hover:border-gray-500'
                              : qDisplay.isUp
                              ? 'bg-[#00c805]/10 text-[#22c55e] border-[#00c805]/40 hover:bg-[#00c805]/20'
                              : 'bg-[#ff3b30]/10 text-[#ef4444] border-[#ff3b30]/40 hover:bg-[#ff3b30]/20'
                          }`}
                          title={`${t.name} — Real Market Delta: ${qDisplay.deltaLabel}`}
                        >
                          {t.symbol} {qDisplay.deltaLabel}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    onClick={() => setExpandedNewsId(isExpanded ? null : item.id)}
                    className="text-[10px] font-bold text-[#4ea8de] hover:text-[#ff9900] flex items-center gap-1 ml-auto cursor-pointer whitespace-nowrap"
                  >
                    <span>{isExpanded ? 'HIDE QUANT ANALYSIS' : 'VIEW QUANT BREAKDOWN'}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Expanded Algorithmic & Time-Series Analysis Drawer */}
                {isExpanded && (
                  <div className="mt-2.5 p-2.5 bg-[#08090a] border border-[#262c36] rounded-[2px] text-xs">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mb-2.5 border-b border-[#262c36] pb-2.5">
                      <div className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36] tabular-nums">
                        <span className="text-[10px] text-gray-500 font-semibold block">
                          PREDICTED VOLATILITY INDEX
                        </span>
                        <div className="flex items-baseline gap-1 mt-0.5">
                          <span className="text-lg font-mono font-bold text-[#ffb000]">
                            {Math.round(displayVolatility)} / 100
                          </span>
                          <span className="text-[10px] text-gray-400">
                            ({trend?.features?.volatilityRegime || 'QUANT'})
                          </span>
                        </div>
                        <div className="w-full bg-[#262c36] h-1 rounded-none mt-1.5 overflow-hidden">
                          <div
                            className="bg-[#ff9900] h-full"
                            style={{ width: `${Math.min(100, displayVolatility)}%` }}
                          />
                        </div>
                      </div>

                      <div className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36] tabular-nums">
                        <span className="text-[10px] text-gray-500 font-semibold block">
                          TIME-SERIES TREND &amp; ALIGNMENT
                        </span>
                        <div className="flex items-baseline gap-2 mt-0.5">
                          <span
                            className={`text-sm font-mono font-bold ${
                              trend?.marketTrend === 'BULLISH'
                                ? 'text-[#22c55e]'
                                : trend?.marketTrend === 'BEARISH'
                                ? 'text-[#ef4444]'
                                : 'text-gray-200'
                            }`}
                          >
                            {trend?.marketTrend || 'PENDING'}
                          </span>
                          <span className="text-[10px] font-mono text-[#38bdf8]">
                            {trend?.timeSeriesAlignment || 'N/A'}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-gray-400">
                          {trend?.features
                            ? `SMA20: $${trend.features.sma20.toFixed(2)} | RNG: ${trend.features.rangePositionPct.toFixed(0)}%`
                            : `VIX Corr: ${item.vixCorrelation >= 0 ? `+${item.vixCorrelation}` : item.vixCorrelation}`}
                        </span>
                      </div>

                      <div className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36] tabular-nums">
                        <span className="text-[10px] text-gray-500 font-semibold block">
                          CONFIDENCE &amp; STOP-LOSS
                        </span>
                        <div className="mt-0.5 font-bold text-gray-100">
                          {trend ? `${Math.round(trend.confidence)}% CONF` : item.recommendedHorizon}
                        </div>
                        <div className="text-[11px] font-mono text-[#facc15] mt-1">
                          Calculated Stop-Loss: -{item.stopLossPct}%
                        </div>
                      </div>
                    </div>

                    {trend?.rationale && (
                      <div className="mb-2.5 p-2 bg-[#14181f] rounded-[2px] border border-[#262c36] text-[11px] text-gray-200">
                        <span className="text-[#ffb000] font-bold block mb-0.5">
                          TIME-SERIES TREND RATIONALE ({trend.headlineSentiment} / {trend.catalystType}):
                        </span>
                        {trend.rationale}
                      </div>
                    )}

                    <div className="mb-2">
                      <h4 className="text-[11px] font-bold text-[#ff9900] uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                        <Target className="w-3.5 h-3.5 text-[#ff9900]" />
                        Algorithmic Execution Targets &amp; Live Market Context
                      </h4>

                      <div className="space-y-1.5">
                        {item.affectedTickers.map((ticker) => {
                          const qDisplay = getRealTickerDisplay(ticker.symbol);
                          return (
                            <div
                              key={ticker.symbol}
                              className="bg-[#14181f] p-2 rounded-[2px] border border-[#262c36] flex flex-col sm:flex-row sm:items-center justify-between gap-2 tabular-nums"
                            >
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => onSelectStock(ticker.symbol)}
                                  className="font-mono font-bold text-sm text-[#ffb000] hover:underline cursor-pointer"
                                >
                                  {ticker.symbol}
                                </button>
                                <span className="text-gray-300 text-[11px]">{ticker.name}</span>
                                <span className="text-[10px] text-gray-500">({ticker.exchange})</span>
                              </div>

                              <div className="flex items-center gap-3">
                                <span className="text-gray-400 font-mono text-[11px]">
                                  Current: {qDisplay.priceLabel}
                                </span>

                                {getActionBadge(ticker.action)}

                                <div className="text-right font-mono">
                                  <span
                                    className={`font-bold ${
                                      !qDisplay.hasReal
                                        ? 'text-gray-500'
                                        : qDisplay.isUp
                                        ? 'text-[#22c55e]'
                                        : 'text-[#ef4444]'
                                    }`}
                                  >
                                    {qDisplay.deltaLabel}
                                  </span>
                                  <span className="text-[10px] text-gray-500 block">
                                    Confidence: {ticker.confidence}%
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
              </div>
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
