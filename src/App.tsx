/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  TerminalHeader,
  TerminalTab,
  ThemeColor,
  StreamSpeed,
} from './components/TerminalHeader';
import { TickerRibbon } from './components/TickerRibbon';
import { NewsVolatilityFeed, YahooFeedStatus } from './components/NewsVolatilityFeed';
import { StockChartStation } from './components/StockChartStation';
import { WorldGeopoliticalMap } from './components/WorldGeopoliticalMap';
import { ForexMatrix } from './components/ForexMatrix';
import { SectorsView } from './components/SectorsView';
import { AlertCenterModal, UrgentAlert } from './components/AlertCenterModal';
import {
  INITIAL_STOCKS,
  INITIAL_FOREX,
  StockTicker,
  ForexPair,
  playTerminalAlertSound,
} from './data/marketData';
import { NewsItem } from './utils/volatilityEngine';
import {
  applyRealQuoteSnapshotsToStocks,
  applyRealForexSnapshots,
  RealForexSnapshot,
} from './utils/marketSyncEngine';
import { FinnhubQuotePanel } from './components/FinnhubQuotePanel';
import {
  FINNHUB_POLL_INTERVAL_MS,
  FinnhubQuote,
  GeminiFinnhubAnalysis,
  mapToFinnhubSymbol,
} from './utils/finnhubQuote';
import { getUsEquityMarketStatus, UsMarketStatus } from './utils/marketHours';
import {
  YAHOO_POLL_INTERVAL_MS,
  FeedSyncSourceStatus,
  VerifiedFeedProvider,
  filterFeedNewsItems,
  isManualNewsItem,
  mergeAndDeduplicateNews,
} from './utils/yahooRss';
import { collectSectorViewSymbols, SectorBucketId } from './utils/sectorGrouping';
import {
  HistoricalNewsSignalInput,
  HistoricalPricePoint,
} from './utils/stochasticSignalEngine';
import { ManualNewsInjectRequest } from './utils/manualNews';
import { ManualInjectSubmitResult } from './components/InjectNewsModal';
import { safeFetchJson } from './utils/safeFetch';
import { ArticleTrendAnalysis, RealQuoteSnapshot } from './utils/timeSeriesEngine';
import { MARKET_UNIVERSE_BY_SYMBOL } from './data/marketUniverse';
import { buildQuoteBatchPlan } from './utils/symbolUniverse';
import { useAuth } from './context/AuthContext';
import { Globe2, DollarSign, X, ArrowUpRight, CheckCircle2 } from 'lucide-react';

interface MarketQuotesApiResponse {
  ok: boolean;
  fetchedAt: string;
  quotes: Record<string, RealQuoteSnapshot>;
  forex: RealForexSnapshot[];
  error?: string;
}

interface YahooRssApiResponse {
  ok: boolean;
  source?: string;
  count?: number;
  countsByProvider?: Partial<Record<VerifiedFeedProvider, number>>;
  feedStatuses?: FeedSyncSourceStatus[];
  items?: NewsItem[];
  manualItems?: NewsItem[];
  error?: string;
}

const MANUAL_NEWS_STORAGE_KEY = 'newspulse_manual_news_v1';

function loadPersistedManualNews(): NewsItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MANUAL_NEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return filterFeedNewsItems(parsed).filter(isManualNewsItem);
  } catch {
    return [];
  }
}

function savePersistedManualNews(items: NewsItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    const manualOnly = filterFeedNewsItems(items).filter(isManualNewsItem).slice(0, 20);
    window.localStorage.setItem(MANUAL_NEWS_STORAGE_KEY, JSON.stringify(manualOnly));
  } catch {
    // Ignore storage quota errors
  }
}

interface TrendAnalyzeApiResponse {
  ok: boolean;
  articleId: string;
  symbol: string;
  trendAnalysis?: ArticleTrendAnalysis;
  quotaExceeded?: boolean;
  notice?: string;
  error?: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TerminalTab>('dashboard');
  const [themeColor, setThemeColor] = useState<ThemeColor>('monochrome');
  const [stocks, setStocks] = useState<StockTicker[]>(() =>
    INITIAL_STOCKS.map((s) => ({
      ...s,
      price: 0,
      change: 0,
      changePct: 0,
      open: 0,
      high: 0,
      low: 0,
      volume: 'N/A',
      hasRealQuote: false,
      dataStatus: 'UNAVAILABLE',
      lastUpdatedAt: null,
    }))
  );
  const [forex, setForex] = useState<ForexPair[]>(INITIAL_FOREX);
  const [newsList, setNewsList] = useState<NewsItem[]>(() => loadPersistedManualNews());
  const [yahooStatus, setYahooStatus] = useState<YahooFeedStatus>({
    loading: true,
    error: null,
    statusMessage: 'Connecting to verified RSS feeds (/api/news/feeds)...',
    lastSync: null,
  });
  const [selectedStockSymbol, setSelectedStockSymbol] = useState<string>('NVDA');
  const [flashingSymbols, setFlashingSymbols] = useState<Record<string, 'up' | 'down'>>({});
  const [analyzingArticleIds, setAnalyzingArticleIds] = useState<Set<string>>(new Set());

  // Real-time sync & refresh state
  const [streamSpeed, setStreamSpeed] = useState<StreamSpeed>('normal');
  const [lastRefreshTime, setLastRefreshTime] = useState<string>('SYNCING...');
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [marketStatus, setMarketStatus] = useState<UsMarketStatus>(() => getUsEquityMarketStatus());
  const seenYahooIdsRef = useRef<Set<string>>(new Set());
  const trendRequestedIdsRef = useRef<Set<string>>(new Set());

  const { watchlist, idToken } = useAuth();

  // Live 30-second Finnhub Quote -> Gemini Prompt state
  const [finnhubQuote, setFinnhubQuote] = useState<FinnhubQuote | null>(null);
  const [finnhubGeminiAnalysis, setFinnhubGeminiAnalysis] = useState<GeminiFinnhubAnalysis | null>(
    null
  );
  const [finnhubAnalysisSource, setFinnhubAnalysisSource] = useState<
    'GEMINI' | 'TIME_SERIES_FALLBACK' | null
  >(null);
  const [finnhubQuotaExceeded, setFinnhubQuotaExceeded] = useState<boolean>(false);
  const [finnhubPromptPreview, setFinnhubPromptPreview] = useState<string | null>(null);
  const [isFetchingFinnhub, setIsFetchingFinnhub] = useState<boolean>(false);
  const [finnhubAutoPoll, setFinnhubAutoPoll] = useState<boolean>(true);
  const [finnhubCountdown, setFinnhubCountdown] = useState<number>(30);
  const [finnhubLastFetchTime, setFinnhubLastFetchTime] = useState<string | null>(null);
  const [finnhubStatusMessage, setFinnhubStatusMessage] = useState<string | null>(null);
  const [finnhubConfigured, setFinnhubConfigured] = useState<boolean | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [geminiFallbackNotice, setGeminiFallbackNotice] = useState<string | null>(null);

  // Audio & Notification state
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(false);
  const [volatilityThreshold, setVolatilityThreshold] = useState<number>(75);
  const [alerts, setAlerts] = useState<UrgentAlert[]>([]);
  const [isAlertModalOpen, setIsAlertModalOpen] = useState<boolean>(false);
  const [unreadAlertCount, setUnreadAlertCount] = useState<number>(0);
  const [activeToast, setActiveToast] = useState<UrgentAlert | null>(null);

  const [extraQuotes, setExtraQuotes] = useState<Record<string, RealQuoteSnapshot>>({});
  const [visibleWatchSymbols, setVisibleWatchSymbols] = useState<string[]>([]);
  const [sectorBatchProgress, setSectorBatchProgress] = useState<string | null>(null);
  const [sectorHistoryNews, setSectorHistoryNews] = useState<HistoricalNewsSignalInput[]>([]);
  const [sectorHistoryPrices, setSectorHistoryPrices] = useState<
    Record<string, HistoricalPricePoint[]>
  >({});
  const [sectorHistoryCutoffIso, setSectorHistoryCutoffIso] = useState<string | null>(null);
  const sectorHydratedRef = useRef<boolean>(false);
  const extraQuotesRef = useRef<Record<string, RealQuoteSnapshot>>({});
  const chartStationRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    extraQuotesRef.current = extraQuotes;
  }, [extraQuotes]);

  // Geopolitical news filter
  const [selectedCountryFilter, setSelectedCountryFilter] = useState<string | null>(null);

  const quotesBySymbol = useMemo(() => {
    const map: Record<string, StockTicker> = {};
    for (const [sym, snap] of Object.entries(extraQuotes)) {
      const upperSym = sym.toUpperCase();
      const meta = MARKET_UNIVERSE_BY_SYMBOL[upperSym];
      const derivedSignal =
        snap.changePct >= 2.0
          ? 'STRONG BUY'
          : snap.changePct >= 0.4
          ? 'BUY'
          : snap.changePct <= -2.0
          ? 'STRONG SHORT'
          : snap.changePct <= -0.4
          ? 'SHORT'
          : 'HOLD';

      map[upperSym] = {
        symbol: snap.symbol,
        name: meta?.name ?? snap.symbol,
        sector: meta?.sector ?? 'US Equities',
        exchange: meta?.exchange ?? 'NASDAQ',
        price: snap.price,
        change: snap.change,
        changePct: snap.changePct,
        open: snap.open,
        high: snap.high,
        low: snap.low,
        volume: snap.volume,
        marketCap: 'N/A',
        peRatio: 0,
        beta: 0,
        week52High: snap.week52High ?? snap.high,
        week52Low: snap.week52Low ?? snap.low,
        algoSignal: derivedSignal,
        signalConfidence: 74,
        country: meta?.country ?? 'United States',
        hasRealQuote: true,
        dataStatus: snap.dataStatus,
        lastUpdatedAt: snap.fetchedAt,
      };
    }
    for (const s of stocks) {
      map[s.symbol.toUpperCase()] = s;
    }
    return map;
  }, [stocks, extraQuotes]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        setNotificationsEnabled(true);
      }
    }
  }, []);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        setNotificationsEnabled(true);
        if (audioEnabled) playTerminalAlertSound('warning');
        new Notification('NewsPulse Notifications Activated', {
          body: 'You will now receive urgent market shock alerts and algorithmic trade signals in real time.',
          icon: '/favicon.ico',
        });
      }
    }
  }, [audioEnabled]);

  const dispatchAlert = useCallback(
    (alert: UrgentAlert) => {
      setAlerts((prev) => [alert, ...prev]);
      setUnreadAlertCount((prev) => prev + 1);
      setActiveToast(alert);

      if (audioEnabled) {
        playTerminalAlertSound(alert.urgency === 'CRITICAL' ? 'critical' : 'warning');
      }

      if (
        notificationsEnabled &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`[NewsPulse ALERT] ${alert.title}`, {
            body: alert.message,
            icon: '/favicon.ico',
          });
        } catch {
          // Fallback silently
        }
      }

      setTimeout(() => {
        setActiveToast((current) => (current?.id === alert.id ? null : current));
      }, 6000);
    },
    [audioEnabled, notificationsEnabled]
  );

  // Real market quotes & FX snapshot fetcher (batched & on-demand to respect API rate limits)
  const fetchRealMarketQuotes = useCallback(
    async (
      extraSymbolList: string[] = [],
      options: { includeFx?: boolean; onlyRequested?: boolean } = {}
    ) => {
      setMarketStatus(getUsEquityMarketStatus());
      const includeFx = options.includeFx ?? true;

      const batchSymbols = options.onlyRequested
        ? buildQuoteBatchPlan({
            activeSymbol: selectedStockSymbol,
            visibleSymbols: extraSymbolList,
            maxBatchSize: 25,
          })
        : buildQuoteBatchPlan({
            activeSymbol: selectedStockSymbol,
            watchlistSymbols: watchlist,
            visibleSymbols: [...visibleWatchSymbols, ...extraSymbolList],
            tapeSymbols: INITIAL_STOCKS.map((s) => s.symbol),
            maxBatchSize: 25,
          });

      if (batchSymbols.length === 0) return true;

      const symbolsParam = batchSymbols.join(',');
      const res = await safeFetchJson<MarketQuotesApiResponse>(
        `/api/market/quotes?symbols=${encodeURIComponent(symbolsParam)}&includeFx=${
          includeFx ? 'true' : 'false'
        }`
      );

      if (!res.ok || !res.data) {
        return false;
      }

      const { quotes, forex: realForex } = res.data;
      if (quotes && Object.keys(quotes).length > 0) {
        setExtraQuotes((prev) => ({ ...prev, ...quotes }));
        setStocks((prev) => {
          const { updatedStocks, flashes } = applyRealQuoteSnapshotsToStocks(prev, quotes);
          setFlashingSymbols(flashes);
          return updatedStocks;
        });
        setTimeout(() => setFlashingSymbols({}), 900);
      }

      if (includeFx && Array.isArray(realForex) && realForex.length > 0) {
        setForex((prev) => applyRealForexSnapshots(prev, realForex));
      }

      const syncTime =
        new Date().toLocaleTimeString('en-US', {
          timeZone: 'America/New_York',
          hour12: false,
        }) + ' ET';
      setLastRefreshTime(syncTime);
      return true;
    },
    [selectedStockSymbol, visibleWatchSymbols, watchlist]
  );

  // Debounced on-demand batch quote fetch when visible paginated symbols in Market Securities Watch change
  useEffect(() => {
    if (visibleWatchSymbols.length === 0) return;

    const nowMs = Date.now();
    const uncachedOrStale = visibleWatchSymbols.filter((sym) => {
      const existing = extraQuotesRef.current[sym.toUpperCase()];
      if (!existing) return true;
      return nowMs - new Date(existing.fetchedAt).getTime() > 45_000;
    });

    if (uncachedOrStale.length === 0) return;

    const timer = setTimeout(() => {
      void fetchRealMarketQuotes(uncachedOrStale, { includeFx: false, onlyRequested: true });
    }, 250);

    return () => clearTimeout(timer);
  }, [visibleWatchSymbols, fetchRealMarketQuotes]);

  // Single-query hydration of cached quotes (all 561 symbols) + strictly trailing 14-day history
  const hydrateSectorsCacheAndHistory = useCallback(async () => {
    const [cachedRes, historyRes] = await Promise.all([
      safeFetchJson<{ ok: boolean; quotes?: Record<string, RealQuoteSnapshot> }>(
        '/api/sectors/cached-quotes'
      ),
      safeFetchJson<{
        ok: boolean;
        cutoffIso?: string;
        newsSignals?: HistoricalNewsSignalInput[];
        priceHistoryBySymbol?: Record<string, HistoricalPricePoint[]>;
      }>('/api/sectors/history'),
    ]);

    if (cachedRes.ok && cachedRes.data?.quotes && Object.keys(cachedRes.data.quotes).length > 0) {
      const incomingQuotes = cachedRes.data.quotes;
      setExtraQuotes((prev) => {
        const merged = { ...prev };
        for (const [sym, snap] of Object.entries(incomingQuotes)) {
          const upper = sym.toUpperCase();
          if (!merged[upper] || Date.parse(snap.fetchedAt) >= Date.parse(merged[upper].fetchedAt)) {
            merged[upper] = snap;
          }
        }
        return merged;
      });
      setStocks((prev) => applyRealQuoteSnapshotsToStocks(prev, incomingQuotes).updatedStocks);
    }

    if (historyRes.ok && historyRes.data?.ok) {
      if (Array.isArray(historyRes.data.newsSignals)) {
        setSectorHistoryNews(historyRes.data.newsSignals);
      }
      if (historyRes.data.priceHistoryBySymbol) {
        setSectorHistoryPrices(historyRes.data.priceHistoryBySymbol);
      }
      if (historyRes.data.cutoffIso) {
        setSectorHistoryCutoffIso(historyRes.data.cutoffIso);
      }
    }
  }, []);

  // Batched on-demand live quote fetch for priority Sectors tickers (chunks of <= 24 to respect API rate limits)
  const refreshSectorQuotes = useCallback(
    async (force = false) => {
      if (force || !sectorHydratedRef.current) {
        sectorHydratedRef.current = true;
        setSectorBatchProgress('HYDRATING CACHE...');
        await hydrateSectorsCacheAndHistory();
      }

      const prioritySymbols = collectSectorViewSymbols(
        INITIAL_STOCKS.map((s) => s.symbol),
        watchlist,
        true,
        false
      );
      const nowMs = Date.now();
      const targets = force
        ? prioritySymbols
        : prioritySymbols.filter((sym) => {
            const existing = extraQuotesRef.current[sym.toUpperCase()];
            if (!existing) return true;
            return nowMs - new Date(existing.fetchedAt).getTime() > 60_000;
          });

      if (targets.length === 0) {
        setSectorBatchProgress(null);
        return;
      }

      const total = targets.length;
      for (let i = 0; i < total; i += 24) {
        const chunk = targets.slice(i, i + 24);
        const doneCount = Math.min(i + chunk.length, total);
        setSectorBatchProgress(`BATCH ${doneCount}/${total}`);
        await fetchRealMarketQuotes(chunk, { includeFx: false, onlyRequested: true });
      }
      setSectorBatchProgress(null);
    },
    [watchlist, fetchRealMarketQuotes, hydrateSectorsCacheAndHistory]
  );

  // On-demand bounded batch loader triggered when expanding a sector or clicking LOAD +24
  const loadSectorQuotesBatch = useCallback(
    async (_sectorId: SectorBucketId, symbols: string[]) => {
      const unique = Array.from(
        new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
      ).slice(0, 48);
      if (unique.length === 0) return;

      const total = unique.length;
      for (let i = 0; i < total; i += 24) {
        const chunk = unique.slice(i, i + 24);
        const doneCount = Math.min(i + chunk.length, total);
        setSectorBatchProgress(`LOADING +${doneCount}/${total}`);
        await fetchRealMarketQuotes(chunk, { includeFx: false, onlyRequested: true });
      }
      setSectorBatchProgress(null);
    },
    [fetchRealMarketQuotes]
  );

  useEffect(() => {
    if (activeTab !== 'sectors') return;
    void refreshSectorQuotes(false);
  }, [activeTab, refreshSectorQuotes]);

  // Analyze only unanalyzed Yahoo Finance stories using time-series features + Gemini (cached on server)
  const analyzeUnanalyzedArticles = useCallback(async (items: NewsItem[]) => {
    const candidates = items
      .filter((item) => !item.trendAnalysis && !trendRequestedIdsRef.current.has(item.id))
      .slice(0, 8);

    if (candidates.length === 0) return;

    for (const item of candidates) {
      trendRequestedIdsRef.current.add(item.id);
    }

    setAnalyzingArticleIds((prev) => {
      const next = new Set(prev);
      candidates.forEach((c) => next.add(c.id));
      return next;
    });

    // Process in batches of 3 to stay fast without overwhelming upstream
    for (let i = 0; i < candidates.length; i += 3) {
      const batch = candidates.slice(i, i + 3);
      await Promise.all(
        batch.map(async (article) => {
          try {
            const primaryAffected = article.affectedTickers[0];
            const symbol = (article.targetSymbol || primaryAffected?.symbol || 'SPY').toUpperCase();
            const res = await safeFetchJson<TrendAnalyzeApiResponse>('/api/news/analyze-trend', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                articleId: article.id,
                title: article.headline,
                summary: article.summary,
                pubDate: article.pubDate || article.timestamp,
                symbol,
                yahooSymbol:
                  primaryAffected?.isExternal && primaryAffected?.yahooSymbol
                    ? primaryAffected.yahooSymbol
                    : undefined,
              }),
            });

            if (res.ok && res.data?.ok && res.data.trendAnalysis) {
              const trendAnalysis = {
                ...res.data.trendAnalysis,
                targetSymbol: (res.data.trendAnalysis.targetSymbol || symbol).toUpperCase(),
              };
              if (res.data.quotaExceeded && res.data.notice) {
                setGeminiFallbackNotice(res.data.notice);
              } else if (trendAnalysis.analysisSource === 'GEMINI') {
                setGeminiFallbackNotice(null);
              }
              setNewsList((prev) =>
                prev.map((n) => {
                  if (n.id !== article.id) return n;
                  const currentTarget = (
                    n.targetSymbol ||
                    n.affectedTickers[0]?.symbol ||
                    ''
                  ).toUpperCase();
                  if (
                    currentTarget &&
                    trendAnalysis.targetSymbol &&
                    currentTarget !== trendAnalysis.targetSymbol
                  ) {
                    return n;
                  }
                  return { ...n, trendAnalysis };
                })
              );
            }
          } finally {
            setAnalyzingArticleIds((prev) => {
              const next = new Set(prev);
              next.delete(article.id);
              return next;
            });
          }
        })
      );
    }
  }, []);

  // Live Data Fetcher: calls Finnhub stock quote endpoint every 30s and passes returned JSON directly into Gemini prompt
  const fetchFinnhubAndAnalyzeWithGemini = useCallback(
    async (symbolToFetch: string) => {
      setIsFetchingFinnhub(true);
      setFinnhubCountdown(Math.round(FINNHUB_POLL_INTERVAL_MS / 1000));
      setMarketStatus(getUsEquityMarketStatus());

      try {
        const quoteRes = await safeFetchJson<{
          ok: boolean;
          configured?: boolean;
          dataStatus?: string;
          quote?: FinnhubQuote;
          error?: string;
        }>(`/api/finnhub/quote?symbol=${encodeURIComponent(symbolToFetch)}`);

        const quotePayload = quoteRes.data;
        setFinnhubConfigured(
          typeof quotePayload?.configured === 'boolean' ? quotePayload.configured : null
        );

        const nowTime =
          new Date().toLocaleTimeString('en-US', {
            timeZone: 'America/New_York',
            hour12: false,
          }) + ' ET';
        setFinnhubLastFetchTime(nowTime);

        if (!quoteRes.ok || !quotePayload?.ok || !quotePayload.quote) {
          setFinnhubStatusMessage(
            quotePayload?.error ||
              quoteRes.error ||
              `Finnhub quote request failed (HTTP ${quoteRes.status})`
          );
          return;
        }

        const returnedQuote: FinnhubQuote = quotePayload.quote;
        setFinnhubQuote(returnedQuote);
        setFinnhubStatusMessage(null);

        // Update terminal stock ticker with live verified Finnhub quote
        setStocks((prev) =>
          prev.map((stock) => {
            if (stock.symbol !== symbolToFetch) return stock;
            const prevPrice = stock.price;
            const nextChange =
              typeof returnedQuote.d === 'number'
                ? Number(returnedQuote.d.toFixed(2))
                : Number((returnedQuote.c - returnedQuote.pc).toFixed(2));
            const nextChangePct =
              typeof returnedQuote.dp === 'number'
                ? Number(returnedQuote.dp.toFixed(2))
                : Number(
                    (((returnedQuote.c - returnedQuote.pc) / (returnedQuote.pc || 1)) * 100).toFixed(
                      2
                    )
                  );

            if (stock.hasRealQuote && prevPrice > 0) {
              setFlashingSymbols((f) => ({
                ...f,
                [stock.symbol]: returnedQuote.c >= prevPrice ? 'up' : 'down',
              }));
            }

            return {
              ...stock,
              price: Number(returnedQuote.c.toFixed(2)),
              change: nextChange,
              changePct: nextChangePct,
              high: Number(returnedQuote.h.toFixed(2)),
              low: Number(returnedQuote.l.toFixed(2)),
              open: Number(returnedQuote.o.toFixed(2)),
              hasRealQuote: true,
              dataStatus: 'LIVE',
              lastUpdatedAt: new Date().toISOString(),
            };
          })
        );

        const analyzeRes = await safeFetchJson<{
          ok: boolean;
          configured?: boolean;
          quotaExceeded?: boolean;
          analysisSource?: 'GEMINI' | 'TIME_SERIES_FALLBACK';
          promptPreview?: string;
          analysis?: GeminiFinnhubAnalysis;
          error?: string;
        }>('/api/finnhub/analyze-quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: symbolToFetch,
            quote: returnedQuote,
          }),
        });

        const analyzePayload = analyzeRes.data;
        setGeminiConfigured(
          typeof analyzePayload?.configured === 'boolean' ? analyzePayload.configured : null
        );
        setFinnhubAnalysisSource(analyzePayload?.analysisSource ?? null);
        setFinnhubQuotaExceeded(Boolean(analyzePayload?.quotaExceeded));

        if (analyzePayload?.promptPreview) {
          setFinnhubPromptPreview(analyzePayload.promptPreview);
        }

        if (analyzePayload?.quotaExceeded && analyzePayload.error) {
          setGeminiFallbackNotice(analyzePayload.error);
          setFinnhubStatusMessage(analyzePayload.error);
        } else if (analyzePayload?.analysisSource === 'GEMINI') {
          setGeminiFallbackNotice(null);
        }

        if (!analyzeRes.ok || !analyzePayload?.ok || !analyzePayload.analysis) {
          setFinnhubStatusMessage(
            analyzePayload?.error ||
              analyzeRes.error ||
              `Gemini quote analysis failed (HTTP ${analyzeRes.status})`
          );
          return;
        }

        const geminiAnalysis: GeminiFinnhubAnalysis = analyzePayload.analysis;
        setFinnhubGeminiAnalysis(geminiAnalysis);

        setStocks((prev) =>
          prev.map((stock) =>
            stock.symbol === symbolToFetch
              ? {
                  ...stock,
                  algoSignal: geminiAnalysis.action,
                  signalConfidence: Math.round(geminiAnalysis.confidence),
                }
              : stock
          )
        );

        if (geminiAnalysis.volatilityScore >= volatilityThreshold) {
          dispatchAlert({
            id: `alert-finnhub-${Date.now()}`,
            title: `FINNHUB + GEMINI: ${symbolToFetch} ${geminiAnalysis.action}`,
            message: geminiAnalysis.thesis,
            urgency: geminiAnalysis.volatilityScore >= 85 ? 'CRITICAL' : 'HIGH',
            timestamp: 'Just now',
            symbol: symbolToFetch,
            action: geminiAnalysis.action,
          });
        }
      } catch (err) {
        setFinnhubStatusMessage(
          err instanceof Error ? err.message : 'Network error polling Finnhub quote'
        );
      } finally {
        setIsFetchingFinnhub(false);
      }
    },
    [dispatchAlert, volatilityThreshold]
  );

  // Clear previous symbol's Finnhub quote snapshot immediately when switching active ticker
  useEffect(() => {
    setFinnhubQuote(null);
    setFinnhubGeminiAnalysis(null);
    setFinnhubAnalysisSource(null);
    setFinnhubQuotaExceeded(false);
    setFinnhubStatusMessage(null);
  }, [selectedStockSymbol]);

  // Trigger Finnhub 30-second live polling loop + 1s countdown clock
  useEffect(() => {
    if (!finnhubAutoPoll) return;

    void fetchFinnhubAndAnalyzeWithGemini(selectedStockSymbol);

    const pollInterval = setInterval(() => {
      void fetchFinnhubAndAnalyzeWithGemini(selectedStockSymbol);
    }, FINNHUB_POLL_INTERVAL_MS);

    const countdownInterval = setInterval(() => {
      setFinnhubCountdown((prev) => (prev <= 1 ? 30 : prev - 1));
    }, 1000);

    return () => {
      clearInterval(pollInterval);
      clearInterval(countdownInterval);
    };
  }, [selectedStockSymbol, finnhubAutoPoll, fetchFinnhubAndAnalyzeWithGemini]);

  // Live Yahoo Finance RSS News Fetcher (polls every 5 minutes = 300_000 ms and on REFRESH WIRE / REFRESH <GO>)
  const fetchYahooRssNews = useCallback(
    async (
      isManual = false
    ): Promise<{
      ok: boolean;
      newCount: number;
      totalIncoming: number;
      error?: string;
    }> => {
      setMarketStatus(getUsEquityMarketStatus());
      const syncTimeStr =
        new Date().toLocaleTimeString('en-US', {
          timeZone: 'America/New_York',
          hour12: false,
        }) + ' ET';

      setYahooStatus((prev) => ({
        ...prev,
        loading: true,
        error: null,
      }));

      try {
        const res = await safeFetchJson<YahooRssApiResponse>('/api/news/feeds');
        const data = res.data;

        if (!res.ok || !data?.ok) {
          const errMsg =
            data?.error ||
            res.error ||
            `Verified RSS feeds error (HTTP ${res.status}). Existing feed stories preserved.`;
          setNewsList((prev) => filterFeedNewsItems(prev));
          setYahooStatus((prev) => ({
            ...prev,
            loading: false,
            error: errMsg,
            statusMessage: null,
          }));
          return { ok: false, newCount: 0, totalIncoming: 0, error: errMsg };
        }

        const rawIncoming: NewsItem[] = Array.isArray(data.items) ? data.items : [];
        const rawManualIncoming: NewsItem[] = Array.isArray(data.manualItems) ? data.manualItems : [];
        const incoming = filterFeedNewsItems([...rawManualIncoming, ...rawIncoming]);
        const incomingVerified = incoming.filter((item) => !isManualNewsItem(item));
        const feedStatuses = Array.isArray(data.feedStatuses) ? data.feedStatuses : undefined;
        const countsByProvider = data.countsByProvider;
        const liveFeedsCount = feedStatuses ? feedStatuses.filter((f) => f.ok).length : null;
        const totalFeedsCount = feedStatuses ? feedStatuses.length : null;
        const feedsSuffix =
          liveFeedsCount !== null && totalFeedsCount !== null
            ? ` · ${liveFeedsCount}/${totalFeedsCount} feeds live`
            : '';

        if (incoming.length === 0) {
          setNewsList((prev) => filterFeedNewsItems(prev));
          setYahooStatus({
            loading: false,
            error: null,
            statusMessage: `Verified RSS feeds returned 0 stories${feedsSuffix}. Existing articles preserved.`,
            lastSync: syncTimeStr,
            countsByProvider,
            feedStatuses,
          });
          return { ok: true, newCount: 0, totalIncoming: 0 };
        }

        const brandNew = incomingVerified.filter((item) => !seenYahooIdsRef.current.has(item.id));
        for (const item of incomingVerified) {
          seenYahooIdsRef.current.add(item.id);
        }

        setNewsList((prev) => {
          const next = mergeAndDeduplicateNews(prev, incoming, 80);
          savePersistedManualNews(next);
          return next;
        });

        // Dynamically look up and cache quotes for newly resolved primary/secondary tickers
        // (including external tickers like SPCX / BARC.L and macro benchmarks like DXY)
        const quoteTargets = new Set<string>();
        for (const item of incoming) {
          const primary = item.affectedTickers[0];
          const primaryLookup =
            primary?.isExternal && primary.yahooSymbol
              ? primary.yahooSymbol.toUpperCase()
              : (item.targetSymbol || primary?.symbol || '').toUpperCase();
          if (primaryLookup && primaryLookup !== 'MACRO' && !extraQuotesRef.current[primaryLookup]) {
            quoteTargets.add(primaryLookup);
          }
          if (quoteTargets.size >= 20) break;
        }
        if (quoteTargets.size < 20) {
          for (const item of incoming) {
            for (const ent of item.affectedTickers.slice(1, 3)) {
              const sym = (ent.isExternal && ent.yahooSymbol ? ent.yahooSymbol : ent.symbol).toUpperCase();
              if (sym && sym !== 'MACRO' && !extraQuotesRef.current[sym]) {
                quoteTargets.add(sym);
                if (quoteTargets.size >= 20) break;
              }
            }
            if (quoteTargets.size >= 20) break;
          }
        }
        if (quoteTargets.size > 0) {
          void fetchRealMarketQuotes(Array.from(quoteTargets), {
            includeFx: false,
            onlyRequested: true,
          });
        }

        // Analyze only newly added or unanalyzed stories via POST /api/news/analyze-trend
        void analyzeUnanalyzedArticles(incoming);

        const topNew = brandNew.find((item) => item.volatilityScore >= volatilityThreshold);
        if (topNew && seenYahooIdsRef.current.size > incomingVerified.length) {
          dispatchAlert({
            id: `alert-rss-${Date.now()}`,
            title: `VERIFIED WIRE: ${topNew.targetSymbol} ${topNew.primaryAction}`,
            message: topNew.headline,
            urgency: topNew.impactScore >= 85 ? 'CRITICAL' : 'HIGH',
            timestamp: 'Just now',
            symbol: topNew.targetSymbol,
            action: topNew.primaryAction,
          });
        }

        setYahooStatus({
          loading: false,
          error: null,
          statusMessage:
            brandNew.length > 0
              ? `Verified RSS synced (${brandNew.length} new, ${incomingVerified.length} stories${feedsSuffix})`
              : isManual
              ? `Verified RSS up to date (0 new; ${incomingVerified.length} stories${feedsSuffix})`
              : `Verified RSS active (${incomingVerified.length} stories${feedsSuffix})`,
          lastSync: syncTimeStr,
          countsByProvider,
          feedStatuses,
        });

        return { ok: true, newCount: brandNew.length, totalIncoming: incomingVerified.length };
      } catch (err) {
        const errMsg =
          err instanceof Error
            ? `Verified RSS feeds unreachable (${err.message}). Existing feed stories preserved.`
            : 'Verified RSS feeds network error. Existing feed stories preserved.';
        setNewsList((prev) => filterFeedNewsItems(prev));
        setYahooStatus((prev) => ({
          ...prev,
          loading: false,
          error: errMsg,
          statusMessage: null,
        }));
        return { ok: false, newCount: 0, totalIncoming: 0, error: errMsg };
      }
    },
    [analyzeUnanalyzedArticles, dispatchAlert, volatilityThreshold, fetchRealMarketQuotes]
  );

  // Manual News Injection handler (text or URL)
  const handleInjectManualNews = useCallback(
    async (payload: ManualNewsInjectRequest): Promise<ManualInjectSubmitResult> => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
      const res = await safeFetchJson<{
        ok: boolean;
        item?: NewsItem;
        extractionStatus?: 'DIRECT' | 'EXTRACTED' | 'FALLBACK';
        extractionMessage?: string;
        error?: string;
      }>('/api/news/inject', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok || !res.data?.ok || !res.data.item) {
        return {
          ok: false,
          error: res.data?.error || res.error || `Injection request failed (HTTP ${res.status})`,
        };
      }

      const injectedNormalized = filterFeedNewsItems([res.data.item])[0];
      if (!injectedNormalized) {
        return { ok: false, error: 'Injected item failed normalization.' };
      }

      setNewsList((prev) => {
        const next = mergeAndDeduplicateNews(prev, [injectedNormalized], 45);
        savePersistedManualNews(next);
        return next;
      });

      const volScore =
        injectedNormalized.trendAnalysis?.volatilityScore ?? injectedNormalized.volatilityScore;
      if (volScore >= volatilityThreshold) {
        dispatchAlert({
          id: `alert-manual-${Date.now()}`,
          title: `INJECTED WIRE: ${injectedNormalized.targetSymbol} ${injectedNormalized.primaryAction}`,
          message: injectedNormalized.headline,
          urgency: injectedNormalized.impactScore >= 85 ? 'CRITICAL' : 'HIGH',
          timestamp: 'Just now',
          symbol: injectedNormalized.targetSymbol,
          action: injectedNormalized.primaryAction,
        });
      }

      return {
        ok: true,
        item: injectedNormalized,
        extractionStatus: res.data.extractionStatus,
        extractionMessage: res.data.extractionMessage,
      };
    },
    [dispatchAlert, volatilityThreshold, idToken]
  );

  const handleRemoveManualNews = useCallback(async (articleId: string) => {
    setNewsList((prev) => {
      const next = prev.filter((item) => item.id !== articleId);
      savePersistedManualNews(next);
      return next;
    });
    const headers: Record<string, string> = {};
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
    await safeFetchJson<{ ok: boolean }>(`/api/news/manual/${encodeURIComponent(articleId)}`, {
      method: 'DELETE',
      headers,
    });
  }, [idToken]);

  // Automatic 5-minute (300_000 ms) polling loop for Yahoo Finance RSS news
  useEffect(() => {
    void fetchYahooRssNews(false);
    const yahooPoll = setInterval(() => {
      void fetchYahooRssNews(false);
    }, YAHOO_POLL_INTERVAL_MS);

    return () => clearInterval(yahooPoll);
  }, [fetchYahooRssNews]);

  // Real market quotes & FX sync loop (no synthetic/random jitter)
  useEffect(() => {
    void fetchRealMarketQuotes();
    if (streamSpeed === 'paused') return;

    const intervalMs =
      streamSpeed === 'fast' ? 15_000 : streamSpeed === 'normal' ? 30_000 : 60_000;
    const quotePoll = setInterval(() => {
      void fetchRealMarketQuotes();
    }, intervalMs);

    return () => clearInterval(quotePoll);
  }, [streamSpeed, fetchRealMarketQuotes]);

  // Instant Real-Time Refresh across ALL feeds (Equities, FX, Candles, Finnhub Quote, Yahoo Finance RSS)
  const handleRefreshAll = useCallback(async () => {
    setIsRefreshing(true);
    if (audioEnabled) playTerminalAlertSound('tick');

    const now = new Date();
    const timeStr =
      now.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour12: false }) + ' ET';
    setLastRefreshTime(timeStr);
    setMarketStatus(getUsEquityMarketStatus(now));
    setRefreshNonce((n) => n + 1);

    const [quotesOk, yahooResult] = await Promise.all([
      fetchRealMarketQuotes(),
      fetchYahooRssNews(true),
      fetchFinnhubAndAnalyzeWithGemini(selectedStockSymbol),
    ]);

    setSyncToast(
      yahooResult.ok
        ? `LIVE FEED SYNCHRONIZED: ${quotesOk ? 'Real Quotes & FX' : 'Quotes Unavailable'}, Verified RSS${
            yahooResult.newCount > 0 ? ` (+${yahooResult.newCount} new)` : ' (up to date)'
          } (${timeStr})`
        : `Market sync (${timeStr}) — Verified RSS unavailable; existing stories preserved`
    );
    setTimeout(() => {
      setSyncToast(null);
    }, 3500);

    setTimeout(() => {
      setIsRefreshing(false);
    }, 450);
  }, [
    audioEnabled,
    fetchFinnhubAndAnalyzeWithGemini,
    fetchRealMarketQuotes,
    fetchYahooRssNews,
    selectedStockSymbol,
  ]);

  // Global Keyboard Shortcuts (F5 or R for instant refresh without reloading window)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (e.key === 'F5') {
        e.preventDefault();
        void handleRefreshAll();
      } else if (e.key === 'r' || e.key === 'R') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          void handleRefreshAll();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleRefreshAll]);

  const handleSelectStock = (symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    setSelectedStockSymbol(clean);
    if (!extraQuotesRef.current[clean]) {
      void fetchRealMarketQuotes([clean], { includeFx: false, onlyRequested: true });
    }
    if (audioEnabled) playTerminalAlertSound('tick');
  };

  const handleQuickSearchStock = (symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    setSelectedStockSymbol(clean);
    setActiveTab('chart');
    if (!extraQuotesRef.current[clean]) {
      void fetchRealMarketQuotes([clean], { includeFx: false, onlyRequested: true });
    }
    if (audioEnabled) playTerminalAlertSound('tick');
    requestAnimationFrame(() => {
      chartStationRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      chartStationRef.current?.focus({ preventScroll: true });
    });
  };

  const handleExecuteCommand = (_cmd: string) => {
    // Routed inside TerminalHeader
  };

  const fxSummaryLine = useMemo(() => {
    const pick = ['EUR/USD', 'USD/JPY', 'GBP/USD'];
    return pick
      .map((pairName) => {
        const fx = forex.find((f) => f.pair === pairName);
        if (!fx || !fx.hasRealQuote || fx.rate <= 0) return `${pairName}: N/A`;
        const prec = pairName.includes('JPY') ? 2 : 4;
        return `${pairName}: ${fx.rate.toFixed(prec)}`;
      })
      .join(' | ');
  }, [forex]);

  return (
    <div className="min-h-screen bg-black text-white flex flex-col antialiased ambient-grid-bg">
      {/* Sleek Translucent Navigation Header */}
      <TerminalHeader
        activeTab={activeTab}
        onTabChange={setActiveTab}
        themeColor={themeColor}
        onThemeChange={setThemeColor}
        audioEnabled={audioEnabled}
        onToggleAudio={() => setAudioEnabled(!audioEnabled)}
        notificationsEnabled={notificationsEnabled}
        onRequestNotifications={requestNotificationPermission}
        onExecuteCommand={handleExecuteCommand}
        onOpenAlertModal={() => {
          setIsAlertModalOpen(true);
          setUnreadAlertCount(0);
        }}
        unreadAlertCount={unreadAlertCount}
        onQuickSearchStock={handleQuickSearchStock}
        onRefreshAll={handleRefreshAll}
        isRefreshing={isRefreshing}
        lastRefreshTime={lastRefreshTime}
        streamSpeed={streamSpeed}
        onChangeStreamSpeed={setStreamSpeed}
        marketStatus={marketStatus}
      />

      {/* Real-Time Sync Confirmation Toast */}
      {syncToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-[#0a0a0a]/95 backdrop-blur-xl border border-white/[0.14] text-zinc-100 text-xs px-4 py-2 rounded-full flex items-center gap-2 pointer-events-none font-mono tabular-nums shadow-2xl">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span className="text-zinc-400">Synced ·</span>
          <span>{syncToast}</span>
        </div>
      )}

      {/* Minimal Horizontal Market Strip */}
      <TickerRibbon
        stocks={stocks}
        selectedSymbol={selectedStockSymbol}
        onSelectStock={handleSelectStock}
        flashingSymbols={flashingSymbols}
      />

      {/* Main View Area */}
      <main className="flex-1 w-full max-w-[1680px] mx-auto px-4 lg:px-6 py-5 overflow-hidden flex flex-col">
        {activeTab === 'dashboard' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 overflow-y-auto">
            {/* Left 7 cols: Algorithmic News Volatility List & Time-Series Trend Intelligence */}
            <div className="lg:col-span-7 flex flex-col min-h-[500px]">
              <NewsVolatilityFeed
                newsList={newsList}
                onSelectStock={handleSelectStock}
                onOpenChart={handleQuickSearchStock}
                selectedCountryFilter={selectedCountryFilter}
                onClearCountryFilter={() => setSelectedCountryFilter(null)}
                onRefreshAll={handleRefreshAll}
                onRefreshWireOnly={() => void fetchYahooRssNews(true)}
                isRefreshing={isRefreshing}
                yahooStatus={yahooStatus}
                geminiNotice={geminiFallbackNotice}
                quotesBySymbol={quotesBySymbol}
                analyzingArticleIds={analyzingArticleIds}
                onInjectNews={handleInjectManualNews}
                onRemoveManualNews={handleRemoveManualNews}
              />
            </div>

            {/* Right 5 cols: Live Finnhub Quote Panel, Compact Chart Station & Bento Quick Links */}
            <div className="lg:col-span-5 flex flex-col gap-5 min-h-[500px]">
              <FinnhubQuotePanel
                symbol={selectedStockSymbol}
                finnhubSymbol={mapToFinnhubSymbol(selectedStockSymbol)}
                quote={finnhubQuote}
                analysis={finnhubGeminiAnalysis}
                promptPreview={finnhubPromptPreview}
                isFetching={isFetchingFinnhub}
                autoPollEnabled={finnhubAutoPoll}
                onToggleAutoPoll={() => setFinnhubAutoPoll((p) => !p)}
                secondsUntilNextFetch={finnhubCountdown}
                lastFetchTime={finnhubLastFetchTime}
                statusMessage={finnhubStatusMessage}
                finnhubConfigured={finnhubConfigured}
                geminiConfigured={geminiConfigured}
                analysisSource={finnhubAnalysisSource}
                quotaExceeded={finnhubQuotaExceeded}
                onManualFetch={() => void fetchFinnhubAndAnalyzeWithGemini(selectedStockSymbol)}
              />

              <div className="flex-none">
                <StockChartStation
                  stocks={stocks}
                  selectedSymbol={selectedStockSymbol}
                  onSelectStock={handleSelectStock}
                  flashingSymbols={flashingSymbols}
                  onRefreshAll={handleRefreshAll}
                  isRefreshing={isRefreshing}
                  refreshNonce={refreshNonce}
                  compact={true}
                  quotesBySymbol={quotesBySymbol}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('map')}
                  className="text-left bg-[#0a0a0a] hover:bg-[#111111] p-5 rounded-2xl border border-white/[0.08] hover:border-white/[0.16] transition-all cursor-pointer flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-white flex items-center gap-2">
                        <Globe2 className="w-4 h-4 text-indigo-400" /> World Map
                      </span>
                      <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      10 global flashpoints tracking Taiwan, Hormuz, Russia, and Fed rate transmission.
                    </p>
                  </div>
                  <span className="text-xs text-indigo-300 font-medium mt-4">
                    Explore map →
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('forex')}
                  className="text-left bg-[#0a0a0a] hover:bg-[#111111] p-5 rounded-2xl border border-white/[0.08] hover:border-white/[0.16] transition-all cursor-pointer flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-white flex items-center gap-2">
                        <DollarSign className="w-4 h-4 text-emerald-400" /> Forex Matrix
                      </span>
                      <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
                    </div>
                    <div className="text-xs text-zinc-400 font-mono tabular-nums leading-relaxed">
                      {fxSummaryLine}
                    </div>
                  </div>
                  <span className="text-xs text-emerald-400 font-medium mt-4">
                    Open matrix →
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* World Map Tab */}
        {activeTab === 'map' && (
          <div className="flex-1 overflow-y-auto">
            <WorldGeopoliticalMap
              onSelectCountryForNewsFilter={(code) => {
                setSelectedCountryFilter(code);
                setActiveTab('dashboard');
              }}
              onSelectStock={(sym) => {
                setSelectedStockSymbol(sym);
                setActiveTab('chart');
              }}
            />
          </div>
        )}

        {/* Stock Chart Station Tab */}
        {activeTab === 'chart' && (
          <div
            ref={chartStationRef}
            tabIndex={-1}
            className="flex-1 overflow-y-auto flex flex-col gap-3 outline-none"
          >
            <StockChartStation
              stocks={stocks}
              selectedSymbol={selectedStockSymbol}
              onSelectStock={handleSelectStock}
              flashingSymbols={flashingSymbols}
              onRefreshAll={handleRefreshAll}
              isRefreshing={isRefreshing}
              refreshNonce={refreshNonce}
              quotesBySymbol={quotesBySymbol}
              onVisibleSymbolsChange={setVisibleWatchSymbols}
            />
            <FinnhubQuotePanel
              symbol={selectedStockSymbol}
              finnhubSymbol={mapToFinnhubSymbol(selectedStockSymbol)}
              quote={finnhubQuote}
              analysis={finnhubGeminiAnalysis}
              promptPreview={finnhubPromptPreview}
              isFetching={isFetchingFinnhub}
              autoPollEnabled={finnhubAutoPoll}
              onToggleAutoPoll={() => setFinnhubAutoPoll((p) => !p)}
              secondsUntilNextFetch={finnhubCountdown}
              lastFetchTime={finnhubLastFetchTime}
              statusMessage={finnhubStatusMessage}
              finnhubConfigured={finnhubConfigured}
              geminiConfigured={geminiConfigured}
              analysisSource={finnhubAnalysisSource}
              quotaExceeded={finnhubQuotaExceeded}
              onManualFetch={() => void fetchFinnhubAndAnalyzeWithGemini(selectedStockSymbol)}
            />
          </div>
        )}

        {/* Sectors Breakdown Tab */}
        {activeTab === 'sectors' && (
          <div className="flex-1 overflow-y-auto">
            <SectorsView
              tapeStocks={stocks}
              watchlistSymbols={watchlist}
              quotesBySymbol={quotesBySymbol}
              selectedSymbol={selectedStockSymbol}
              onSelectStock={handleQuickSearchStock}
              onRefreshQuotes={() => void refreshSectorQuotes(true)}
              onLoadSectorQuotes={(sectorId, symbols) =>
                void loadSectorQuotesBatch(sectorId, symbols)
              }
              isRefreshing={isRefreshing || Boolean(sectorBatchProgress)}
              batchProgressText={sectorBatchProgress}
              liveNewsList={newsList}
              historyNewsSignals={sectorHistoryNews}
              historyPricePointsBySymbol={sectorHistoryPrices}
              historyCutoffIso={sectorHistoryCutoffIso}
            />
          </div>
        )}

        {/* Forex Matrix Tab */}
        {activeTab === 'forex' && (
          <div className="flex-1 overflow-hidden">
            <ForexMatrix forexList={forex} />
          </div>
        )}
      </main>

      {/* Floating Push Notification Toast */}
      {activeToast && (
        <div className="fixed bottom-5 right-5 max-w-sm w-full bg-[#0a0a0a]/95 backdrop-blur-xl border border-white/[0.14] rounded-2xl p-4 z-50 shadow-2xl">
          <div className="flex items-start justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-400"></span>
              <span className="text-[10px] font-mono font-medium text-rose-300 bg-rose-500/10 px-2 py-0.5 rounded-full border border-rose-500/20">
                {activeToast.urgency} ALERT
              </span>
            </div>
            <button onClick={() => setActiveToast(null)} className="text-zinc-500 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          <h4 className="text-sm font-semibold text-white">{activeToast.title}</h4>
          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{activeToast.message}</p>

          {activeToast.symbol && (
            <div className="mt-3 pt-3 border-t border-white/[0.08] flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  handleQuickSearchStock(activeToast.symbol!);
                  setActiveToast(null);
                }}
                title={`Open ${activeToast.symbol} chart`}
                className="text-zinc-400 hover:text-white px-2 py-1 rounded-full hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                Target:{' '}
                <strong className="text-white font-mono underline decoration-white/30 underline-offset-2">
                  {activeToast.symbol}
                </strong>
              </button>
              <button
                onClick={() => {
                  handleQuickSearchStock(activeToast.symbol!);
                  setActiveToast(null);
                }}
                className="px-3 py-1 rounded-full bg-white text-black font-medium hover:bg-zinc-200 cursor-pointer transition-colors"
              >
                View Chart →
              </button>
            </div>
          )}
        </div>
      )}

      {/* Urgent Alerts Modal */}
      <AlertCenterModal
        isOpen={isAlertModalOpen}
        onClose={() => setIsAlertModalOpen(false)}
        alerts={alerts}
        onClearAlerts={() => setAlerts([])}
        audioEnabled={audioEnabled}
        onToggleAudio={() => setAudioEnabled(!audioEnabled)}
        notificationsEnabled={notificationsEnabled}
        onRequestNotifications={requestNotificationPermission}
        onSelectStock={(sym) => {
          setSelectedStockSymbol(sym);
          setActiveTab('chart');
        }}
        volatilityThreshold={volatilityThreshold}
        onUpdateThreshold={setVolatilityThreshold}
      />
    </div>
  );
}
