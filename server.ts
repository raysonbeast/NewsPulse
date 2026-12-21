/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import sanitizeHtml from 'sanitize-html';
import dotenv from 'dotenv';
import path from 'path';
import dns from 'node:dns/promises';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { analyzeMarketHeadline } from './src/utils/volatilityEngine.ts';
import {
  validateSymbol,
  mapToFinnhubSymbol,
  buildFinnhubQuoteUrl,
  isValidFinnhubQuote,
  buildGeminiFinnhubPrompt,
  computeDeterministicFinnhubAnalysis,
  FinnhubQuote,
  GeminiFinnhubAnalysis,
} from './src/utils/finnhubQuote.ts';
import {
  YAHOO_RSS_URL,
  YAHOO_RSS_FEED_CANDIDATES,
  VERIFIED_RSS_FEEDS,
  FeedSyncSourceStatus,
  VerifiedFeedProvider,
  parseRssXml,
  parseYahooRssXml,
  buildFeedNewsItems,
  buildYahooNewsItems,
  mergeAndDeduplicateNews,
  balanceNewsBySector,
} from './src/utils/yahooRss.ts';
import {
  mapToYahooSymbol,
  getYahooRangeAndInterval,
  formatCompactVolume,
  Timeframe,
} from './src/utils/marketSymbols.ts';
import {
  ArticleTrendAnalysis,
  CandlePoint,
  computeDeterministicArticleTrend,
  computeTimeSeriesFeatures,
  MarketDataStatus,
  RealQuoteSnapshot,
  TimeSeriesFeatures,
} from './src/utils/timeSeriesEngine.ts';
import { getUsEquityMarketStatus } from './src/utils/marketHours.ts';
import { RealForexSnapshot } from './src/utils/marketSyncEngine.ts';
import { MARKET_UNIVERSE } from './src/data/marketUniverse.ts';
import {
  computeUniverseCounts,
  filterSymbolUniverse,
  paginateSymbols,
} from './src/utils/symbolUniverse.ts';
import { requireAuth, requireAuthOrAdminToken, AuthRequest } from './src/middleware/auth.ts';
import {
  addUserWatchlistSymbol,
  getOrCreateUser,
  getUserWatchlist,
  removeUserWatchlistSymbol,
} from './src/db/users.ts';
import {
  buildManualNewsItem,
  deriveFallbackHeadlineFromUrl,
  extractArticleMetadataFromHtml,
  isAllowedFinancialHost,
  isBlockedPrivateHostOrIp,
  validatePublicHttpUrl,
} from './src/utils/manualNews.ts';
import {
  deletePersistedManualArticle,
  getAllLatestCachedQuotes,
  getCachedFinnhubQuoteSignal,
  getCachedTrendAnalysis,
  getCachedTrendMapForArticles,
  getLatestCachedQuotesBySymbols,
  getPersistedManualArticles,
  getRecentPersistedVerifiedArticles,
  getRecentPersistedYahooArticles,
  getTrailing14DayNewsSignals,
  getTrailing14DayPriceHistory,
  persistFinnhubGeminiSignal,
  persistQuoteSnapshot,
  persistQuoteSnapshotsBatch,
  persistYahooArticles,
  upsertTrendAnalysis,
} from './src/db/marketRepository.ts';
import {
  filterTrailing14Days,
  FOURTEEN_DAYS_MS,
  HistoricalPricePoint,
} from './src/utils/stochasticSignalEngine.ts';
import {
  cleanEnvValue,
  redactSensitiveTokens,
} from './src/utils/envSecurity.ts';
import {
  createGeminiCooldownTracker,
  parseGeminiError,
} from './src/utils/geminiError.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '64kb' }));

const apiReadLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { ok: false, error: 'Too many API requests. Please retry shortly.' },
});

const authLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { ok: false, error: 'Too many authenticated requests. Please retry shortly.' },
});

const expensiveActionLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { ok: false, error: 'Rate limit exceeded for analysis or fetch endpoint. Please wait a minute.' },
});

const staticSpaLimiter = rateLimit({
  windowMs: 60_000,
  limit: 180,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

app.use('/api', apiReadLimiter);

function requireJsonContentType(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const ct = (req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return res.status(415).json({ ok: false, error: 'Content-Type must be application/json.' });
  }
  return next();
}

function setBoundedMapEntry<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

const MAX_CANDLES_CACHE = 300;
const MAX_TREND_CACHE = 500;
const MAX_QUOTE_SIGNAL_CACHE = 500;

function getConfiguredKey(val: string | undefined, placeholder: string): string | null {
  const cleaned = cleanEnvValue(val);
  if (!cleaned || cleaned === placeholder) return null;
  return cleaned;
}

// Initialize Gemini SDK if API key is present
const apiKey = getConfiguredKey(process.env.GEMINI_API_KEY, 'MY_GEMINI_API_KEY');
let aiClient: GoogleGenAI | null = null;
if (apiKey) {
  try {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'NewsPulse/5.0',
        },
      },
    });
  } catch (err) {
    console.warn(
      'Failed to initialize GoogleGenAI client:',
      err instanceof Error ? redactSensitiveTokens(err.message) : 'Unknown error'
    );
  }
}

interface YahooChartFetchResult {
  symbol: string;
  yahooSymbol: string;
  timeframe: Timeframe;
  dataStatus: MarketDataStatus;
  marketState: string;
  fetchedAt: string;
  regularMarketTime: string | null;
  quote: RealQuoteSnapshot | null;
  candles: CandlePoint[];
  timeSeriesFeatures: TimeSeriesFeatures | null;
}

const candlesMemoryCache = new Map<string, { expiresAt: number; result: YahooChartFetchResult }>();
const trendMemoryCache = new Map<string, ArticleTrendAnalysis>();

function trendCacheKey(articleId: string, symbol: string): string {
  return `${articleId}:${symbol.trim().toUpperCase()}`;
}

function resolveHydratedTrendForItem<
  T extends {
    id: string;
    targetSymbol?: string;
    affectedTickers?: Array<{ symbol: string }>;
    trendAnalysis?: ArticleTrendAnalysis;
  }
>(item: T, cachedTrends: Record<string, ArticleTrendAnalysis>): ArticleTrendAnalysis | undefined {
  const targetSym = (item.targetSymbol || item.affectedTickers?.[0]?.symbol || '').trim().toUpperCase();
  const compositeKey = targetSym ? trendCacheKey(item.id, targetSym) : item.id;
  const candidate =
    cachedTrends[compositeKey] ??
    trendMemoryCache.get(compositeKey) ??
    item.trendAnalysis;
  if (!candidate) return undefined;
  const candidateSym = (candidate.targetSymbol || candidate.features?.symbol || '').trim().toUpperCase();
  if (targetSym && candidateSym && candidateSym !== targetSym) {
    return undefined;
  }
  return candidate;
}
const finnhubSignalMemoryCache = new Map<
  string,
  {
    analysis: GeminiFinnhubAnalysis;
    model: string;
    analysisSource: 'GEMINI' | 'TIME_SERIES_FALLBACK';
    analyzedAt: string;
  }
>();
let yahooRateLimitedUntilMs = 0;
const geminiCooldown = createGeminiCooldownTracker();

const VALID_TIMEFRAMES = new Set<Timeframe>(['1D', '5D', '1M', '6M', '1Y', '5Y']);

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const runWorker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  };

  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function formatCandleTimeLabel(timestampMs: number, timeframe: Timeframe): string {
  const date = new Date(timestampMs);
  if (timeframe === '1D' || timeframe === '5D') {
    return date.toLocaleTimeString('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  if (timeframe === '5Y') {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      year: '2-digit',
    });
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

async function fetchYahooChartSeries(
  rawSymbol: string,
  timeframe: Timeframe = '1M'
): Promise<YahooChartFetchResult> {
  const safeSymbol = validateSymbol(rawSymbol);
  const yahooSymbol = mapToYahooSymbol(safeSymbol);
  const cacheKey = `${yahooSymbol}:${timeframe}`;
  const cached = candlesMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  if (Date.now() < yahooRateLimitedUntilMs) {
    throw new Error('Upstream market data temporarily throttled; serving cached data.');
  }

  const { range, interval } = getYahooRangeAndInterval(timeframe);
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let chartPayload: any = null;
  let lastError = 'Yahoo Finance chart endpoint unavailable';

  for (const host of hosts) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(
        yahooSymbol
      )}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; NewsPulse/5.0)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(7_000),
      });

      if (res.status === 429) {
        yahooRateLimitedUntilMs = Date.now() + 20_000;
        lastError = 'Market data HTTP 429 (rate limited)';
        break;
      }

      if (!res.ok) {
        lastError = `Market data HTTP ${res.status}`;
        continue;
      }

      const json = await res.json();
      const resultNode = json?.chart?.result?.[0];
      if (resultNode) {
        chartPayload = resultNode;
        break;
      }
      lastError = json?.chart?.error?.description || 'Empty market chart response';
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Market data fetch failed';
    }
  }

  if (!chartPayload) {
    throw new Error(lastError);
  }

  const meta = chartPayload.meta ?? {};
  const timestamps: number[] = Array.isArray(chartPayload.timestamp) ? chartPayload.timestamp : [];
  const quoteSeries = chartPayload.indicators?.quote?.[0] ?? {};
  const opens: Array<number | null> = Array.isArray(quoteSeries.open) ? quoteSeries.open : [];
  const highs: Array<number | null> = Array.isArray(quoteSeries.high) ? quoteSeries.high : [];
  const lows: Array<number | null> = Array.isArray(quoteSeries.low) ? quoteSeries.low : [];
  const closes: Array<number | null> = Array.isArray(quoteSeries.close) ? quoteSeries.close : [];
  const volumes: Array<number | null> = Array.isArray(quoteSeries.volume) ? quoteSeries.volume : [];

  const candles: CandlePoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const tsSec = timestamps[i];
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    if (
      typeof tsSec !== 'number' ||
      typeof o !== 'number' ||
      typeof h !== 'number' ||
      typeof l !== 'number' ||
      typeof c !== 'number' ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c) ||
      c <= 0
    ) {
      continue;
    }

    const vol = typeof volumes[i] === 'number' && Number.isFinite(volumes[i]) ? volumes[i]! : 0;
    const timestampMs = tsSec * 1000;
    candles.push({
      time: formatCandleTimeLabel(timestampMs, timeframe),
      timestamp: timestampMs,
      open: Number(o.toFixed(4)),
      high: Number(h.toFixed(4)),
      low: Number(l.toFixed(4)),
      close: Number(c.toFixed(4)),
      volume: Math.max(0, Math.round(vol)),
    });
  }

  const fetchedAt = new Date().toISOString();
  const marketStatus = getUsEquityMarketStatus();
  const isAlwaysOpen =
    yahooSymbol.endsWith('=X') || yahooSymbol === 'BTC-USD' || yahooSymbol === 'ETH-USD';

  // Determine whether regular session is actively trading right now
  const regPeriod = meta.currentTradingPeriod?.regular;
  const nowSec = Math.floor(Date.now() / 1000);
  const inTradingPeriod =
    typeof regPeriod?.start === 'number' &&
    typeof regPeriod?.end === 'number' &&
    nowSec >= regPeriod.start &&
    nowSec <= regPeriod.end;

  const dataStatus: MarketDataStatus =
    isAlwaysOpen || inTradingPeriod || (marketStatus.nyse === 'OPEN' && !yahooSymbol.includes('.'))
      ? 'LIVE'
      : 'LAST_CLOSE';

  const marketState = dataStatus === 'LIVE' ? 'REGULAR' : 'CLOSED';
  const lastCandle = candles[candles.length - 1];
  const latestPrice =
    typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
      ? meta.regularMarketPrice
      : lastCandle?.close ?? 0;

  const prevClose =
    typeof meta.previousClose === 'number' && meta.previousClose > 0
      ? meta.previousClose
      : typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
      ? meta.chartPreviousClose
      : candles[0]?.open ?? latestPrice;

  const change =
    typeof meta.fulldayChange === 'number' && Number.isFinite(meta.fulldayChange)
      ? meta.fulldayChange
      : latestPrice - prevClose;
  const changePct =
    typeof meta.fulldayChangePercent === 'number' && Number.isFinite(meta.fulldayChangePercent)
      ? meta.fulldayChangePercent
      : typeof meta.regularMarketChangePercent === 'number' && Number.isFinite(meta.regularMarketChangePercent)
      ? meta.regularMarketChangePercent
      : prevClose > 0
      ? ((latestPrice - prevClose) / prevClose) * 100
      : 0;

  const dayOpen = lastCandle?.open ?? latestPrice;
  const dayHigh =
    typeof meta.regularMarketDayHigh === 'number' && meta.regularMarketDayHigh > 0
      ? meta.regularMarketDayHigh
      : lastCandle?.high ?? latestPrice;
  const dayLow =
    typeof meta.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0
      ? meta.regularMarketDayLow
      : lastCandle?.low ?? latestPrice;
  const rawVolume =
    typeof meta.regularMarketVolume === 'number' && meta.regularMarketVolume > 0
      ? meta.regularMarketVolume
      : lastCandle?.volume ?? 0;

  const regularMarketTime =
    typeof meta.regularMarketTime === 'number'
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : null;

  const quote: RealQuoteSnapshot | null =
    latestPrice > 0
      ? {
          symbol: safeSymbol,
          yahooSymbol,
          price: Number(latestPrice.toFixed(4)),
          change: Number(change.toFixed(4)),
          changePct: Number(changePct.toFixed(2)),
          open: Number(dayOpen.toFixed(4)),
          high: Number(dayHigh.toFixed(4)),
          low: Number(dayLow.toFixed(4)),
          previousClose: Number(prevClose.toFixed(4)),
          volume: formatCompactVolume(rawVolume),
          rawVolume,
          week52High:
            typeof meta.fiftyTwoWeekHigh === 'number'
              ? Number(meta.fiftyTwoWeekHigh.toFixed(2))
              : undefined,
          week52Low:
            typeof meta.fiftyTwoWeekLow === 'number'
              ? Number(meta.fiftyTwoWeekLow.toFixed(2))
              : undefined,
          marketState,
          dataStatus,
          quoteTimestamp:
            typeof meta.regularMarketTime === 'number'
              ? meta.regularMarketTime
              : Math.floor(Date.now() / 1000),
          fetchedAt,
        }
      : null;

  const timeSeriesFeatures = computeTimeSeriesFeatures(safeSymbol, candles);

  const result: YahooChartFetchResult = {
    symbol: safeSymbol,
    yahooSymbol,
    timeframe,
    dataStatus,
    marketState,
    fetchedAt,
    regularMarketTime,
    quote,
    candles,
    timeSeriesFeatures,
  };

  setBoundedMapEntry(
    candlesMemoryCache,
    cacheKey,
    {
      expiresAt: Date.now() + 45_000,
      result,
    },
    MAX_CANDLES_CACHE
  );

  return result;
}

// Health check endpoint
app.get('/api/health', (_req, res) => {
  const finnhubKey = getConfiguredKey(process.env.FINNHUB_API_KEY, 'MY_FINNHUB_API_KEY');
  const cooldownState = geminiCooldown.shouldSkipGemini();
  res.json({
    status: 'ONLINE',
    service: 'NewsPulse Market Intelligence Engine',
    geminiConfigured: !!aiClient,
    geminiCooldownActive: cooldownState.skip,
    geminiNotice: cooldownState.notice,
    finnhubConfigured: !!finnhubKey,
    timestamp: new Date().toISOString(),
  });
});

// Authenticated user session & watchlist endpoints (protected by Firebase Auth + rate limiting)
app.get('/api/user/session', authLimiter, requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@firebase.local`;
    const userRecord = await getOrCreateUser(uid, email);
    const watchlist = await getUserWatchlist(uid, email);
    return res.json({
      ok: true,
      user: { uid: userRecord.uid, email: userRecord.email },
      watchlist,
    });
  } catch (error) {
    console.error('Error in /api/user/session:', error);
    return res.status(500).json({ ok: false, error: 'Failed to synchronize user session' });
  }
});

app.post('/api/user/watchlist', authLimiter, requireJsonContentType, requireAuth, async (req: AuthRequest, res) => {
  try {
    const rawSymbol = typeof req.body?.symbol === 'string' ? req.body.symbol : '';
    const symbol = validateSymbol(rawSymbol);
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@firebase.local`;
    const watchlist = await addUserWatchlistSymbol(uid, email, symbol);
    return res.json({ ok: true, watchlist });
  } catch (error) {
    return res.status(400).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to update watchlist',
    });
  }
});

app.delete('/api/user/watchlist/:symbol', authLimiter, requireAuth, async (req: AuthRequest, res) => {
  try {
    const symbol = validateSymbol(req.params.symbol || '');
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@firebase.local`;
    const watchlist = await removeUserWatchlistSymbol(uid, email, symbol);
    return res.json({ ok: true, watchlist });
  } catch (error) {
    return res.status(400).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to remove watchlist symbol',
    });
  }
});

// Search & Paginated Market Universe Endpoint (S&P 500, NASDAQ, NYSE, Global)
app.get('/api/market/symbols', (req, res) => {
  const universe = typeof req.query.universe === 'string' ? req.query.universe : 'ALL';
  const sector = typeof req.query.sector === 'string' ? req.query.sector : 'ALL';
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const requestedPage = Number(req.query.page ?? 1);
  const requestedPageSize = Number(req.query.pageSize ?? 25);

  const filtered = filterSymbolUniverse(MARKET_UNIVERSE, {
    filter: universe,
    sector,
    query,
  });
  const paginated = paginateSymbols(filtered, requestedPage, requestedPageSize);

  return res.json({
    ok: true,
    universe,
    query,
    ...paginated,
    counts: computeUniverseCounts(MARKET_UNIVERSE),
  });
});

// Real historical OHLCV candles endpoint
app.get('/api/market/candles', async (req, res) => {
  const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'NVDA';
  const rawTf = typeof req.query.timeframe === 'string' ? req.query.timeframe.toUpperCase() : '1D';
  const timeframe: Timeframe = VALID_TIMEFRAMES.has(rawTf as Timeframe)
    ? (rawTf as Timeframe)
    : '1D';

  try {
    const data = await fetchYahooChartSeries(rawSymbol, timeframe);
    if (data.quote) {
      void persistQuoteSnapshotsBatch([data.quote]).catch(() => {});
    }
    return res.json({
      ok: data.candles.length > 0,
      ...data,
      error: data.candles.length === 0 ? `No historical candle bars available for ${data.symbol}.` : null,
    });
  } catch (error) {
    const fallbackQuotes = await getLatestCachedQuotesBySymbols([rawSymbol], 3_600_000).catch(
      () => ({} as Record<string, RealQuoteSnapshot>)
    );
    const safeSym = rawSymbol.trim().toUpperCase();
    return res.status(502).json({
      ok: false,
      symbol: safeSym,
      timeframe,
      dataStatus: 'UNAVAILABLE',
      quote: fallbackQuotes[safeSym] ?? null,
      candles: [],
      timeSeriesFeatures: null,
      fetchedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Failed to load historical market candles',
    });
  }
});

// Real multi-symbol equity + FX snapshot endpoint (batched, throttled, & PostgreSQL cached)
app.get('/api/market/quotes', async (req, res) => {
  const rawSymbols =
    typeof req.query.symbols === 'string'
      ? req.query.symbols
      : 'NVDA,AAPL,MSFT,TSM,TSLA,XOM,JPM,LMT,6758,7203,9988,ASML,BTC/USD,CL.1,GC.1';
  const includeFx = req.query.includeFx !== 'false';

  const symbolList = Array.from(
    new Set(
      rawSymbols
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 25)
    )
  );

  const quotes: Record<string, RealQuoteSnapshot> = {};
  const missingForLiveFetch: string[] = [];

  // 1. Check short-TTL in-memory cache first
  for (const sym of symbolList) {
    try {
      const safeSym = validateSymbol(sym);
      const yahooSym = mapToYahooSymbol(safeSym);
      const mem = candlesMemoryCache.get(`${yahooSym}:1D`);
      if (mem && mem.expiresAt > Date.now() && mem.result.quote) {
        quotes[mem.result.symbol] = mem.result.quote;
        continue;
      }
      missingForLiveFetch.push(safeSym);
    } catch {
      // Skip malformed symbol
    }
  }

  // 2. Hydrate fresh Cloud SQL snapshots (<= 45s old) before hitting upstream, keeping stale DB fallback ready
  const dbRecent =
    missingForLiveFetch.length > 0
      ? await getLatestCachedQuotesBySymbols(missingForLiveFetch, 3_600_000).catch(
          () => ({} as Record<string, RealQuoteSnapshot>)
        )
      : {};

  const toFetchUpstream: string[] = [];
  const dbFreshCutoffMs = Date.now() - 40_000;
  for (const sym of missingForLiveFetch) {
    const dbSnap = dbRecent[sym];
    if (dbSnap && new Date(dbSnap.fetchedAt).getTime() >= dbFreshCutoffMs) {
      quotes[sym] = dbSnap;
    } else {
      toFetchUpstream.push(sym);
    }
  }

  // 3. Throttled, bounded-concurrency upstream Yahoo Finance fetch (max 4 concurrent)
  const freshToPersist: RealQuoteSnapshot[] = [];
  const quoteTask = mapWithConcurrency(toFetchUpstream, 4, async (sym) => {
    try {
      const series = await fetchYahooChartSeries(sym, '1D');
      if (series.quote) {
        quotes[series.symbol] = series.quote;
        freshToPersist.push(series.quote);
        return;
      }
    } catch {
      // Fallback to Cloud SQL cached quote if upstream failed or rate-limited
    }

    if (dbRecent[sym]) {
      quotes[sym] = {
        ...dbRecent[sym],
        dataStatus: dbRecent[sym].dataStatus === 'LIVE' ? 'LAST_CLOSE' : dbRecent[sym].dataStatus,
      };
    }
  });

  const fxPairs = ['EUR/USD', 'USD/JPY', 'GBP/USD', 'USD/CNY', 'AUD/USD', 'USD/CHF'];
  const forex: RealForexSnapshot[] = [];

  const fxTask = includeFx
    ? (async () => {
        let frankfurterRates: Record<string, number> = {};
        let frankfurterDate = new Date().toISOString();
        try {
          const fkRes = await fetch(
            'https://api.frankfurter.app/latest?from=USD&to=EUR,JPY,GBP,CNY,AUD,CHF',
            { signal: AbortSignal.timeout(5_000) }
          );
          if (fkRes.ok) {
            const fkJson = await fkRes.json();
            if (fkJson?.rates && typeof fkJson.rates === 'object') {
              frankfurterRates = fkJson.rates;
              frankfurterDate = fkJson.date ? `${fkJson.date}T16:00:00Z` : frankfurterDate;
            }
          }
        } catch {
          // Continue with Yahoo FX
        }

        await mapWithConcurrency(fxPairs, 3, async (pair) => {
          try {
            const series = await fetchYahooChartSeries(pair, '1D');
            if (series.quote && series.quote.price > 0) {
              const isJPY = pair.includes('JPY');
              const spread = isJPY ? 0.02 : 0.0002;
              const rate = series.quote.price;
              forex.push({
                pair,
                rate,
                change: series.quote.change,
                changePct: series.quote.changePct,
                bid: Number((rate - spread / 2).toFixed(isJPY ? 2 : 4)),
                ask: Number((rate + spread / 2).toFixed(isJPY ? 2 : 4)),
                high: series.quote.high,
                low: series.quote.low,
                dataStatus: series.dataStatus,
                fetchedAt: series.fetchedAt,
              });
              return;
            }
          } catch {
            // Fallback to Frankfurter spot rate if available
          }

          const [base, quoteCcy] = pair.split('/');
          let spotRate = 0;
          if (base === 'USD' && typeof frankfurterRates[quoteCcy] === 'number') {
            spotRate = frankfurterRates[quoteCcy];
          } else if (
            quoteCcy === 'USD' &&
            typeof frankfurterRates[base] === 'number' &&
            frankfurterRates[base] > 0
          ) {
            spotRate = 1 / frankfurterRates[base];
          }

          if (spotRate > 0) {
            const isJPY = pair.includes('JPY');
            const spread = isJPY ? 0.02 : 0.0002;
            forex.push({
              pair,
              rate: spotRate,
              change: 0,
              changePct: 0,
              bid: Number((spotRate - spread / 2).toFixed(isJPY ? 2 : 4)),
              ask: Number((spotRate + spread / 2).toFixed(isJPY ? 2 : 4)),
              high: spotRate,
              low: spotRate,
              dataStatus: 'LAST_CLOSE',
              fetchedAt: frankfurterDate,
            });
          }
        });
      })()
    : Promise.resolve();

  await Promise.all([quoteTask, fxTask]);

  if (freshToPersist.length > 0) {
    void persistQuoteSnapshotsBatch(freshToPersist).catch(() => {});
  }

  return res.json({
    ok: Object.keys(quotes).length > 0 || forex.length > 0,
    fetchedAt: new Date().toISOString(),
    quotes,
    forex,
  });
});

// Fast single-query Cloud SQL + in-memory cache hydration across all 561 universe symbols (zero upstream calls)
app.get('/api/sectors/cached-quotes', async (_req, res) => {
  try {
    const dbQuotes = await getAllLatestCachedQuotes(FOURTEEN_DAYS_MS);
    const merged: Record<string, RealQuoteSnapshot> = { ...dbQuotes };

    // Overlay freshest in-memory cached 1D snapshots
    for (const entry of candlesMemoryCache.values()) {
      const q = entry.result.quote;
      if (!q || !Number.isFinite(q.price) || q.price <= 0) continue;
      const sym = q.symbol.toUpperCase();
      const existing = merged[sym];
      if (!existing || Date.parse(q.fetchedAt) >= Date.parse(existing.fetchedAt)) {
        merged[sym] = q;
      }
    }

    return res.json({
      ok: true,
      count: Object.keys(merged).length,
      fetchedAt: new Date().toISOString(),
      quotes: merged,
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      count: 0,
      quotes: {},
      error: error instanceof Error ? error.message : 'Failed to read cached sector quotes',
    });
  }
});

// Strictly trailing 14-day news sentiment & historical price points for deterministic stochastic sector modeling
app.get('/api/sectors/history', async (_req, res) => {
  const nowMs = Date.now();
  const cutoffIso = new Date(nowMs - FOURTEEN_DAYS_MS).toISOString();

  try {
    const [newsSignals, dbPriceHistory] = await Promise.all([
      getTrailing14DayNewsSignals(500, nowMs),
      getTrailing14DayPriceHistory(24, nowMs),
    ]);

    const priceHistoryBySymbol: Record<string, HistoricalPricePoint[]> = { ...dbPriceHistory };

    // Merge real cached candle closes (strictly trailing 14 days) for richer drift/volatility estimates
    for (const entry of candlesMemoryCache.values()) {
      const sym = entry.result.symbol.toUpperCase();
      const candles = Array.isArray(entry.result.candles) ? entry.result.candles : [];
      if (candles.length === 0) continue;

      const candlePoints: HistoricalPricePoint[] = candles
        .filter((c) => Number.isFinite(c.close) && c.close > 0 && Number.isFinite(c.timestamp))
        .map((c) => ({
          timestampMs: c.timestamp < 1e12 ? c.timestamp * 1000 : c.timestamp,
          price: Number(c.close.toFixed(4)),
        }));

      const recentCandlePts = filterTrailing14Days(candlePoints, nowMs);
      if (recentCandlePts.length === 0) continue;

      const combined = [...(priceHistoryBySymbol[sym] ?? []), ...recentCandlePts].sort(
        (a, b) => a.timestampMs - b.timestampMs
      );
      // Sample evenly down to max 24 points to keep payload tiny and fast
      if (combined.length > 24) {
        const stride = (combined.length - 1) / 23;
        const sampled: HistoricalPricePoint[] = [];
        for (let i = 0; i < 24; i++) {
          sampled.push(combined[Math.round(i * stride)]);
        }
        priceHistoryBySymbol[sym] = sampled;
      } else {
        priceHistoryBySymbol[sym] = combined;
      }
    }

    return res.json({
      ok: true,
      windowDays: 14,
      cutoffIso,
      newsCount: newsSignals.length,
      priceSymbolCount: Object.keys(priceHistoryBySymbol).length,
      newsSignals,
      priceHistoryBySymbol,
      fetchedAt: new Date(nowMs).toISOString(),
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      windowDays: 14,
      cutoffIso,
      newsCount: 0,
      priceSymbolCount: 0,
      newsSignals: [],
      priceHistoryBySymbol: {},
      error: error instanceof Error ? error.message : 'Failed to load 14-day sector history',
    });
  }
});

// Live Finnhub Stock Quote Proxy Route (uses fetch() on https://finnhub.io/api/v1/quote)
app.get('/api/finnhub/quote', async (req, res) => {
  try {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'NVDA';
    let safeSymbol: string;
    let finnhubSymbol: string;
    try {
      safeSymbol = validateSymbol(rawSymbol);
      finnhubSymbol = mapToFinnhubSymbol(safeSymbol);
    } catch (err) {
      return res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid symbol parameter',
      });
    }

    const finnhubKey = getConfiguredKey(process.env.FINNHUB_API_KEY, 'MY_FINNHUB_API_KEY');
    if (!finnhubKey) {
      return res.status(200).json({
        ok: false,
        configured: false,
        dataStatus: 'UNCONFIGURED',
        symbol: safeSymbol,
        finnhubSymbol,
        errorCode: 'FINNHUB_KEY_MISSING',
        error: 'FINNHUB_API_KEY is not configured in server environment variables (.env). Add your Finnhub key to stream live Finnhub quotes.',
      });
    }

    const finnhubUrl = buildFinnhubQuoteUrl(finnhubSymbol, finnhubKey);
    const upstreamRes = await fetch(finnhubUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7_000),
    });

    if (!upstreamRes.ok) {
      const errText = await upstreamRes.text().catch(() => '');
      const safeErrSnippet = redactSensitiveTokens(errText).slice(0, 120);
      return res.status(upstreamRes.status >= 400 ? upstreamRes.status : 502).json({
        ok: false,
        configured: true,
        dataStatus: 'UNAVAILABLE',
        symbol: safeSymbol,
        finnhubSymbol,
        errorCode: `FINNHUB_HTTP_${upstreamRes.status}`,
        error: `Finnhub API responded with HTTP ${upstreamRes.status}${safeErrSnippet ? `: ${safeErrSnippet}` : ''}`,
      });
    }

    const quoteJson = await upstreamRes.json();
    if (!isValidFinnhubQuote(quoteJson)) {
      return res.status(422).json({
        ok: false,
        configured: true,
        dataStatus: 'UNAVAILABLE',
        symbol: safeSymbol,
        finnhubSymbol,
        errorCode: 'FINNHUB_EMPTY_QUOTE',
        error: `Finnhub returned no active quote data for "${finnhubSymbol}".`,
        raw: quoteJson,
      });
    }

    const marketStatus = getUsEquityMarketStatus();
    const dataStatus: MarketDataStatus = marketStatus.nyse === 'OPEN' ? 'LIVE' : 'LAST_CLOSE';

    // Persist snapshot to PostgreSQL without blocking quote delivery
    void persistQuoteSnapshot({
      symbol: safeSymbol,
      finnhubSymbol,
      source: 'FINNHUB',
      quote: quoteJson,
    }).catch(() => {});

    return res.json({
      ok: true,
      configured: true,
      dataStatus,
      symbol: safeSymbol,
      finnhubSymbol,
      fetchedAt: new Date().toISOString(),
      quote: quoteJson,
    });
  } catch (error) {
    const safeMessage =
      error instanceof Error ? redactSensitiveTokens(error.message) : 'Failed to fetch live Finnhub quote';
    console.error('Finnhub quote fetch error:', safeMessage);
    return res.status(502).json({
      ok: false,
      configured: true,
      dataStatus: 'UNAVAILABLE',
      errorCode: 'FINNHUB_FETCH_FAILED',
      error: safeMessage,
    });
  }
});

// Passes the validated/server-verified Finnhub quote JSON directly into the Gemini-4-Hydrogen prompt
app.post('/api/finnhub/analyze-quote', expensiveActionLimiter, requireJsonContentType, async (req, res) => {
  try {
    const { symbol, quote: rawClientQuote } = req.body ?? {};
    if (typeof symbol !== 'string' || !symbol.trim()) {
      return res.status(400).json({ ok: false, error: 'Ticker symbol is required' });
    }

    let safeSymbol: string;
    try {
      safeSymbol = validateSymbol(symbol);
    } catch (err) {
      return res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid symbol',
      });
    }

    // Verify quote authenticity: when FINNHUB_API_KEY is configured, fetch authoritatively from Finnhub server-side.
    // Otherwise validate strict schema & financial invariants and strip any untrusted extra properties.
    let quote: FinnhubQuote | null = null;
    let quoteAuthenticity: 'SERVER_VERIFIED' | 'VALIDATED_CLIENT_SNAPSHOT' = 'VALIDATED_CLIENT_SNAPSHOT';
    const finnhubKey = getConfiguredKey(process.env.FINNHUB_API_KEY, 'MY_FINNHUB_API_KEY');
    if (finnhubKey) {
      try {
        const finnhubSymbol = mapToFinnhubSymbol(safeSymbol);
        const authoritativeUrl = buildFinnhubQuoteUrl(finnhubSymbol, finnhubKey);
        const authRes = await fetch(authoritativeUrl, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(6_000),
        });
        if (authRes.ok) {
          const authJson = await authRes.json();
          if (isValidFinnhubQuote(authJson)) {
            quote = {
              c: authJson.c,
              d: typeof authJson.d === 'number' && Number.isFinite(authJson.d) ? authJson.d : null,
              dp: typeof authJson.dp === 'number' && Number.isFinite(authJson.dp) ? authJson.dp : null,
              h: authJson.h,
              l: authJson.l,
              o: authJson.o,
              pc: authJson.pc,
              t: authJson.t,
            };
            quoteAuthenticity = 'SERVER_VERIFIED';
          }
        }
      } catch {
        // Fall through to strict schema verification of provided quote payload
      }
    }

    if (!quote) {
      if (!isValidFinnhubQuote(rawClientQuote)) {
        return res.status(400).json({
          ok: false,
          error: 'Valid Finnhub quote JSON payload ({ c, h, l, o, pc, t }) is required',
        });
      }
      const nowSec = Math.floor(Date.now() / 1000);
      const maxSkewSec = 366 * 86400;
      if (
        rawClientQuote.h < rawClientQuote.l ||
        rawClientQuote.c <= 0 ||
        rawClientQuote.o < 0 ||
        rawClientQuote.pc < 0 ||
        Math.abs(rawClientQuote.t - nowSec) > maxSkewSec
      ) {
        return res.status(400).json({
          ok: false,
          error: 'Quote payload failed integrity bounds (price/high/low/timestamp).',
        });
      }
      // Reconstruct clean object with only allowlisted numeric fields to strip injected properties
      quote = {
        c: rawClientQuote.c,
        d: typeof rawClientQuote.d === 'number' && Number.isFinite(rawClientQuote.d) ? rawClientQuote.d : null,
        dp: typeof rawClientQuote.dp === 'number' && Number.isFinite(rawClientQuote.dp) ? rawClientQuote.dp : null,
        h: rawClientQuote.h,
        l: rawClientQuote.l,
        o: rawClientQuote.o,
        pc: rawClientQuote.pc,
        t: Math.round(rawClientQuote.t),
      };
    }

    const prompt = buildGeminiFinnhubPrompt(safeSymbol, quote);
    const quoteCacheKey = `quote:${safeSymbol}:${quoteAuthenticity}:${Math.round(quote.t)}`;

    // Check in-memory & PostgreSQL cache first so unchanged quotes don't burn Gemini quota
    const memSignal = finnhubSignalMemoryCache.get(quoteCacheKey);
    if (memSignal) {
      const memFallback = memSignal.analysisSource === 'TIME_SERIES_FALLBACK';
      return res.json({
        ok: true,
        cached: true,
        configured: !!aiClient,
        quotaExceeded: memFallback,
        quoteAuthenticity,
        analysisSource: memSignal.analysisSource,
        model: memSignal.model,
        symbol: safeSymbol,
        quoteUsed: quote,
        promptPreview: prompt,
        analysis: memSignal.analysis,
        analyzedAt: memSignal.analyzedAt,
        error: memFallback ? geminiCooldown.getNotice() ?? undefined : undefined,
      });
    }

    const dbSignal = await getCachedFinnhubQuoteSignal(safeSymbol, quote.t).catch(() => null);
    if (dbSignal) {
      setBoundedMapEntry(finnhubSignalMemoryCache, quoteCacheKey, dbSignal, MAX_QUOTE_SIGNAL_CACHE);
      const dbFallback = dbSignal.analysisSource === 'TIME_SERIES_FALLBACK';
      return res.json({
        ok: true,
        cached: true,
        configured: !!aiClient,
        quotaExceeded: dbFallback,
        quoteAuthenticity,
        analysisSource: dbSignal.analysisSource,
        model: dbSignal.model,
        symbol: safeSymbol,
        quoteUsed: quote,
        promptPreview: prompt,
        analysis: dbSignal.analysis,
        analyzedAt: dbSignal.analyzedAt,
        error: dbFallback ? geminiCooldown.getNotice() ?? undefined : undefined,
      });
    }

    if (!aiClient) {
      return res.status(200).json({
        ok: false,
        configured: false,
        symbol: safeSymbol,
        promptPreview: prompt,
        errorCode: 'GEMINI_KEY_MISSING',
        error: 'GEMINI_API_KEY is not configured in server environment variables (.env).',
      });
    }

    const buildFinnhubFallbackResponse = (notice: string, quotaExceeded = true) => {
      const fallbackAnalysis = computeDeterministicFinnhubAnalysis(safeSymbol, quote!);
      const analyzedAt = new Date().toISOString();
      setBoundedMapEntry(
        finnhubSignalMemoryCache,
        quoteCacheKey,
        {
          analysis: fallbackAnalysis,
          model: 'deterministic-intraday-v1',
          analysisSource: 'TIME_SERIES_FALLBACK',
          analyzedAt,
        },
        MAX_QUOTE_SIGNAL_CACHE
      );
      void persistFinnhubGeminiSignal({
        symbol: safeSymbol,
        quoteTimestamp: quote!.t,
        model: 'deterministic-intraday-v1',
        analysisSource: 'TIME_SERIES_FALLBACK',
        analysis: fallbackAnalysis,
      }).catch(() => {});

      return res.status(200).json({
        ok: true,
        configured: true,
        quotaExceeded,
        analysisSource: 'TIME_SERIES_FALLBACK',
        model: 'deterministic-intraday-v1',
        symbol: safeSymbol,
        quoteUsed: quote,
        promptPreview: prompt,
        analysis: fallbackAnalysis,
        analyzedAt,
        error: notice,
      });
    };

    const cooldown = geminiCooldown.shouldSkipGemini();
    if (cooldown.skip) {
      return buildFinnhubFallbackResponse(
        cooldown.notice || 'Gemini API credits/quota exhausted — deterministic time-series quantitative analysis active.',
        cooldown.quotaExceeded || true
      );
    }

    let response: Awaited<ReturnType<typeof aiClient.models.generateContent>> | null = null;
    let lastErr: unknown = null;
    const delaysMs = [0, 600, 1400];

    for (const delay of delaysMs) {
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      try {
        response = await aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                action: {
                  type: Type.STRING,
                  description: 'One of STRONG BUY, BUY, HOLD, SHORT, STRONG SHORT',
                },
                confidence: {
                  type: Type.NUMBER,
                  description: 'Confidence percentage from 50 to 99',
                },
                volatilityScore: {
                  type: Type.NUMBER,
                  description: 'Predicted volatility score from 0 to 100',
                },
                targetPriceDeltaPct: {
                  type: Type.NUMBER,
                  description: 'Projected percentage price move e.g. 2.4 or -3.1',
                },
                supportLevel: {
                  type: Type.NUMBER,
                  description: 'Nearest intraday support level in USD',
                },
                resistanceLevel: {
                  type: Type.NUMBER,
                  description: 'Nearest intraday resistance level in USD',
                },
                intradayRegime: {
                  type: Type.STRING,
                  description: 'One of BREAKOUT, MEAN_REVERSION, DISTRIBUTION, ACCUMULATION, CONSOLIDATION',
                },
                thesis: {
                  type: Type.STRING,
                  description: 'Concise 1-2 sentence quantitative thesis referencing exact Finnhub quote metrics',
                },
              },
              required: [
                'action',
                'confidence',
                'volatilityScore',
                'targetPriceDeltaPct',
                'supportLevel',
                'resistanceLevel',
                'intradayRegime',
                'thesis',
              ],
            },
          },
        });
        break;
      } catch (err) {
        lastErr = err;
        const parsed = parseGeminiError(err);
        if (parsed.isCreditDepleted || !parsed.isTransient) {
          break;
        }
      }
    }

    if (!response) {
      const recorded = geminiCooldown.recordGeminiFailure(lastErr);
      if (recorded.parsed.isFallbackEligible) {
        if (recorded.shouldLogOnce) {
          console.info(`[NewsPulse] Gemini fallback enabled: ${recorded.parsed.friendlyMessage}`);
        }
        return buildFinnhubFallbackResponse(
          recorded.parsed.friendlyMessage,
          recorded.parsed.isQuotaOrRateLimited || true
        );
      }

      return res.status(503).json({
        ok: false,
        configured: true,
        quotaExceeded: false,
        quoteUsed: quote,
        promptPreview: prompt,
        error: recorded.parsed.friendlyMessage,
      });
    }

    geminiCooldown.recordGeminiSuccess();
    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return res.status(502).json({
        ok: false,
        configured: true,
        promptPreview: prompt,
        error: 'Gemini returned an empty response',
      });
    }

    const analysis = JSON.parse(rawText) as GeminiFinnhubAnalysis;
    const analyzedAt = new Date().toISOString();
    setBoundedMapEntry(
      finnhubSignalMemoryCache,
      quoteCacheKey,
      {
        analysis,
        model: 'gemini-4-hydrogen',
        analysisSource: 'GEMINI',
        analyzedAt,
      },
      MAX_QUOTE_SIGNAL_CACHE
    );
    void persistFinnhubGeminiSignal({
      symbol: safeSymbol,
      quoteTimestamp: quote.t,
      model: 'gemini-4-hydrogen',
      analysisSource: 'GEMINI',
      analysis,
    }).catch(() => {});

    return res.json({
      ok: true,
      configured: true,
      quotaExceeded: false,
      analysisSource: 'GEMINI',
      model: 'gemini-4-hydrogen',
      symbol: safeSymbol,
      quoteUsed: quote,
      promptPreview: prompt,
      analysis,
      analyzedAt,
    });
  } catch (error) {
    console.error('Error in /api/finnhub/analyze-quote:', error);
    return res.status(502).json({
      ok: false,
      configured: true,
      error: error instanceof Error ? error.message : 'Failed to analyze Finnhub quote with Gemini',
    });
  }
});

// Live Yahoo Finance RSS News Endpoint (fetches, parses, deduplicates, and persists to Cloud SQL)
app.get('/api/news/yahoo', async (_req, res) => {
  try {
    let lastStatus = 0;
    let lastError = 'Failed to fetch Yahoo Finance RSS feed';
    let xmlText = '';
    let activeFeedUrl: string = YAHOO_RSS_URL;

    for (const candidateUrl of YAHOO_RSS_FEED_CANDIDATES) {
      try {
        const upstreamRes = await fetch(candidateUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; NewsPulse/5.0)',
            Accept: 'application/rss+xml, application/xml, text/xml, */*',
          },
          signal: AbortSignal.timeout(8_000),
        });

        lastStatus = upstreamRes.status;
        if (!upstreamRes.ok) {
          lastError = `Yahoo Finance RSS responded with HTTP ${upstreamRes.status}`;
          continue;
        }

        const body = await upstreamRes.text();
        if (body.includes('<item') && body.includes('<rss')) {
          xmlText = body;
          activeFeedUrl = candidateUrl;
          break;
        }
        lastError = 'Yahoo Finance feed did not return valid RSS XML';
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Network error fetching Yahoo Finance RSS';
      }
    }

    const persistedManual = await getPersistedManualArticles(20).catch(() => []);

    if (!xmlText) {
      // Fallback gracefully to persisted Yahoo Finance stories in Cloud SQL if available
      const cachedArticles = await getRecentPersistedYahooArticles(30).catch(() => []);
      if (cachedArticles.length > 0 || persistedManual.length > 0) {
        const allIds = [...cachedArticles, ...persistedManual].map((i) => i.id);
        const cachedTrends = await getCachedTrendMapForArticles(allIds).catch(
          () => ({} as Record<string, ArticleTrendAnalysis>)
        );
        const hydrateList = (list: typeof cachedArticles) =>
          list.map((item) => ({
            ...item,
            trendAnalysis: resolveHydratedTrendForItem(item, cachedTrends),
          }));
        return res.json({
          ok: true,
          source: 'YAHOO_FINANCE_RSS',
          feedUrl: YAHOO_RSS_URL,
          fromCache: true,
          count: cachedArticles.length,
          fetchedAt: new Date().toISOString(),
          items: hydrateList(cachedArticles),
          manualItems: hydrateList(persistedManual),
        });
      }

      return res.status(502).json({
        ok: false,
        source: 'YAHOO_FINANCE_RSS',
        feedUrl: YAHOO_RSS_URL,
        upstreamStatus: lastStatus || undefined,
        error: lastError,
      });
    }

    const now = new Date();
    const parsedEntries = parseYahooRssXml(xmlText, 25);
    const items = buildYahooNewsItems(parsedEntries, now);

    const pubDateMap = new Map<string, string>();
    items.forEach((item, idx) => {
      const entry = parsedEntries[idx];
      if (entry?.pubDate) pubDateMap.set(item.id, entry.pubDate);
    });

    // Persist deduplicated Yahoo Finance RSS stories into Cloud SQL
    await persistYahooArticles(items, pubDateMap).catch((dbErr) => {
      console.warn('Yahoo article persistence skipped:', dbErr instanceof Error ? dbErr.message : dbErr);
    });

    // Hydrate any cached trend analyses from Cloud SQL or memory so repeat polls skip re-analysis
    const allIds = [...items, ...persistedManual].map((i) => i.id);
    const cachedTrends = await getCachedTrendMapForArticles(allIds).catch(
      () => ({} as Record<string, ArticleTrendAnalysis>)
    );
    const hydratedItems = items.map((item) => {
      const cached = resolveHydratedTrendForItem(item, cachedTrends);
      return cached ? { ...item, trendAnalysis: cached } : { ...item, trendAnalysis: undefined };
    });
    const hydratedManualItems = persistedManual.map((item) => {
      const cached = resolveHydratedTrendForItem(item, cachedTrends);
      return cached ? { ...item, trendAnalysis: cached } : { ...item, trendAnalysis: undefined };
    });

    return res.json({
      ok: true,
      source: 'YAHOO_FINANCE_RSS',
      feedUrl: activeFeedUrl,
      count: hydratedItems.length,
      fetchedAt: now.toISOString(),
      items: hydratedItems,
      manualItems: hydratedManualItems,
    });
  } catch (error) {
    console.error('Yahoo Finance RSS fetch error:', error);
    return res.status(502).json({
      ok: false,
      source: 'YAHOO_FINANCE_RSS',
      feedUrl: YAHOO_RSS_URL,
      error: error instanceof Error ? error.message : 'Failed to fetch Yahoo Finance RSS feed',
    });
  }
});

// Multi-Source Verified RSS Endpoint (Yahoo Finance, CNBC, Financial Times, Wall Street Journal)
// Gracefully handles per-feed timeouts/errors without fabricating content or scraping paywalled articles.
app.get('/api/news/feeds', async (_req, res) => {
  try {
    const now = new Date();
    const settled = await Promise.allSettled(
      VERIFIED_RSS_FEEDS.map(async (feed) => {
        const upstreamRes = await fetch(feed.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; NewsPulse/5.0)',
            Accept: 'application/rss+xml, application/xml, text/xml, */*',
          },
          signal: AbortSignal.timeout(8_000),
        });

        if (!upstreamRes.ok) {
          throw new Error(`HTTP ${upstreamRes.status}`);
        }

        const xmlText = await upstreamRes.text();
        if (!xmlText.includes('<item') || !xmlText.includes('<rss')) {
          throw new Error('Invalid RSS XML response');
        }

        const entries = parseRssXml(xmlText, {
          maxEntries: feed.maxEntries,
          provider: feed.provider,
          sourceLabel: feed.label,
          category: feed.category,
          paywalled: feed.paywalled,
        });
        const built = buildFeedNewsItems(entries, now, feed.provider);
        const pubMap = new Map<string, string>();
        built.forEach((item, idx) => {
          const entry = entries[idx];
          if (entry?.pubDate) pubMap.set(item.id, entry.pubDate);
        });

        return {
          feed,
          items: built,
          pubMap,
        };
      })
    );

    const feedStatuses: FeedSyncSourceStatus[] = [];
    const collectedItems: ReturnType<typeof buildFeedNewsItems> = [];
    const pubDateMap = new Map<string, string>();
    const countsByProvider: Record<VerifiedFeedProvider, number> = {
      YAHOO_FINANCE_RSS: 0,
      CNBC_RSS: 0,
      FT_RSS: 0,
      WSJ_RSS: 0,
    };

    settled.forEach((outcome, idx) => {
      const feed = VERIFIED_RSS_FEEDS[idx];
      if (outcome.status === 'fulfilled') {
        const { items, pubMap } = outcome.value;
        feedStatuses.push({
          id: feed.id,
          provider: feed.provider,
          label: feed.label,
          category: feed.category,
          ok: true,
          count: items.length,
          paywalled: feed.paywalled,
        });
        collectedItems.push(...items);
        pubMap.forEach((val, key) => pubDateMap.set(key, val));
      } else {
        const errMsg =
          outcome.reason instanceof Error ? outcome.reason.message : 'Feed request failed';
        feedStatuses.push({
          id: feed.id,
          provider: feed.provider,
          label: feed.label,
          category: feed.category,
          ok: false,
          count: 0,
          paywalled: feed.paywalled,
          error: errMsg,
        });
      }
    });

    const persistedManual = await getPersistedManualArticles(20).catch(() => []);
    const dedupedItems = mergeAndDeduplicateNews([], collectedItems, 200);

    // If every live upstream feed failed simultaneously, fall back only to verified persisted DB stories
    if (dedupedItems.length === 0) {
      const cachedArticles = await getRecentPersistedVerifiedArticles(80).catch(() => []);
      if (cachedArticles.length > 0 || persistedManual.length > 0) {
        const allIds = [...cachedArticles, ...persistedManual].map((i) => i.id);
        const cachedTrends = await getCachedTrendMapForArticles(allIds).catch(
          () => ({} as Record<string, ArticleTrendAnalysis>)
        );
        const hydrateList = (list: typeof cachedArticles) =>
          list.map((item) => ({
            ...item,
            trendAnalysis: resolveHydratedTrendForItem(item, cachedTrends),
          }));
        const balancedCache = balanceNewsBySector(hydrateList(cachedArticles), {
          topN: 10,
          maxPerSectorInTop: 2,
        });
        for (const item of balancedCache) {
          if (item.feedProvider && item.feedProvider in countsByProvider) {
            countsByProvider[item.feedProvider as VerifiedFeedProvider]++;
          }
        }
        return res.json({
          ok: true,
          source: 'VERIFIED_MULTI_RSS',
          fromCache: true,
          count: balancedCache.length,
          countsByProvider,
          feedStatuses,
          fetchedAt: now.toISOString(),
          items: balancedCache,
          manualItems: hydrateList(persistedManual),
        });
      }

      return res.status(502).json({
        ok: false,
        source: 'VERIFIED_MULTI_RSS',
        feedStatuses,
        error: 'All verified RSS feeds failed to respond. Existing feed articles preserved.',
      });
    }

    // Balance across all deduped items first so high-impact stories from FT/WSJ compete fairly
    const balancedAll = balanceNewsBySector(dedupedItems, {
      topN: 10,
      maxPerSectorInTop: 2,
    });
    const topTen = balancedAll.slice(0, 10);
    const tailPool = balancedAll.slice(10);
    const providerOrder: VerifiedFeedProvider[] = [
      'YAHOO_FINANCE_RSS',
      'CNBC_RSS',
      'FT_RSS',
      'WSJ_RSS',
    ];
    const providerBuckets = new Map<VerifiedFeedProvider, typeof tailPool>(
      providerOrder.map((p) => [p, []])
    );
    for (const item of tailPool) {
      const p = (item.feedProvider as VerifiedFeedProvider) || 'YAHOO_FINANCE_RSS';
      if (providerBuckets.has(p)) {
        providerBuckets.get(p)!.push(item);
      }
    }
    const balancedTail: typeof tailPool = [];
    while (balancedTail.length < 70) {
      let picked = false;
      for (const p of providerOrder) {
        const bucket = providerBuckets.get(p)!;
        if (bucket.length > 0 && balancedTail.length < 70) {
          balancedTail.push(bucket.shift()!);
          picked = true;
        }
      }
      if (!picked) break;
    }
    const balancedItems = [...topTen, ...balancedTail];
    for (const item of balancedItems) {
      if (item.feedProvider && item.feedProvider in countsByProvider) {
        countsByProvider[item.feedProvider as VerifiedFeedProvider]++;
      }
    }

    await persistYahooArticles(balancedItems, pubDateMap).catch((dbErr) => {
      console.warn('Multi-RSS article persistence skipped:', dbErr instanceof Error ? dbErr.message : dbErr);
    });

    const allIds = [...balancedItems, ...persistedManual].map((i) => i.id);
    const cachedTrends = await getCachedTrendMapForArticles(allIds).catch(
      () => ({} as Record<string, ArticleTrendAnalysis>)
    );
    const hydratedItems = balancedItems.map((item) => {
      const cached = resolveHydratedTrendForItem(item, cachedTrends);
      return cached ? { ...item, trendAnalysis: cached } : { ...item, trendAnalysis: undefined };
    });
    const hydratedManualItems = persistedManual.map((item) => {
      const cached = resolveHydratedTrendForItem(item, cachedTrends);
      return cached ? { ...item, trendAnalysis: cached } : { ...item, trendAnalysis: undefined };
    });

    return res.json({
      ok: true,
      source: 'VERIFIED_MULTI_RSS',
      count: hydratedItems.length,
      countsByProvider,
      feedStatuses,
      fetchedAt: now.toISOString(),
      items: hydratedItems,
      manualItems: hydratedManualItems,
    });
  } catch (error) {
    console.error('Multi-source RSS fetch error:', error);
    return res.status(502).json({
      ok: false,
      source: 'VERIFIED_MULTI_RSS',
      error: error instanceof Error ? error.message : 'Failed to fetch verified RSS feeds',
    });
  }
});

async function computeAndCacheArticleTrend(params: {
  articleId: string;
  title: string;
  summary: string;
  pubDate: string;
  symbol: string;
  yahooSymbol?: string;
  forceRefresh?: boolean;
}): Promise<{
  cached: boolean;
  articleId: string;
  symbol: string;
  trendAnalysis: ArticleTrendAnalysis;
  features: TimeSeriesFeatures | null;
  quotaExceeded?: boolean;
  notice?: string;
}> {
  let safeSymbol = 'SPY';
  try {
    safeSymbol = validateSymbol(params.symbol && params.symbol.trim() ? params.symbol : 'SPY');
  } catch {
    safeSymbol = 'SPY';
  }

  let fetchSymbol = safeSymbol;
  if (params.yahooSymbol && params.yahooSymbol.trim()) {
    try {
      fetchSymbol = validateSymbol(params.yahooSymbol);
    } catch {
      fetchSymbol = safeSymbol;
    }
  }

  const safeArticleId = params.articleId.trim().slice(0, 128);
  const safeTitle = params.title.trim().slice(0, 300);
  const safeSummary = String(params.summary).slice(0, 2000);
  const contentHash = crypto
    .createHash('sha256')
    .update(`${safeTitle}\n${safeSummary}`)
    .digest('hex')
    .slice(0, 12);
  const memKey = `${trendCacheKey(safeArticleId, safeSymbol)}:${contentHash}`;
  const cacheKey = `article:${safeArticleId}:${safeSymbol}:${contentHash}`;

  if (!params.forceRefresh) {
    const memCached = trendMemoryCache.get(memKey) ?? trendMemoryCache.get(trendCacheKey(safeArticleId, safeSymbol));
    if (memCached) {
      const cooldown = geminiCooldown.shouldSkipGemini();
      const isFallback = memCached.analysisSource === 'TIME_SERIES_FALLBACK';
      return {
        cached: true,
        articleId: safeArticleId,
        symbol: safeSymbol,
        trendAnalysis: memCached,
        features: memCached.features ?? null,
        quotaExceeded: isFallback && cooldown.skip,
        notice: isFallback ? cooldown.notice ?? undefined : undefined,
      };
    }

    const dbCached = await getCachedTrendAnalysis(cacheKey).catch(() => null);
    if (dbCached) {
      const hydrated = { ...dbCached.trendAnalysis, targetSymbol: safeSymbol };
      setBoundedMapEntry(trendMemoryCache, memKey, hydrated, MAX_TREND_CACHE);
      const cooldown = geminiCooldown.shouldSkipGemini();
      const isFallback = hydrated.analysisSource === 'TIME_SERIES_FALLBACK';
      return {
        cached: true,
        articleId: safeArticleId,
        symbol: safeSymbol,
        trendAnalysis: hydrated,
        features: dbCached.features,
        quotaExceeded: isFallback && cooldown.skip,
        notice: isFallback ? cooldown.notice ?? undefined : undefined,
      };
    }
  }

  // Compute real time series features for the article's affected symbol (1M daily bars for SMA20 + RVOL)
  let features: TimeSeriesFeatures | null = null;
  if (safeSymbol !== 'MACRO') {
    try {
      const series = await fetchYahooChartSeries(fetchSymbol, '1M');
      features = series.timeSeriesFeatures
        ? { ...series.timeSeriesFeatures, symbol: safeSymbol }
        : null;
    } catch {
      features = null;
    }
  }

  let trendAnalysis: ArticleTrendAnalysis | null = null;
  let quotaExceeded = false;
  let notice: string | undefined;

  const cooldown = geminiCooldown.shouldSkipGemini();
  if (aiClient && cooldown.skip) {
    quotaExceeded = cooldown.quotaExceeded || true;
    notice = cooldown.notice ?? undefined;
  } else if (aiClient) {
    try {
      const prompt = `You are a Bloomberg quantitative equity & macro strategist inside NewsPulse.
Analyze the following market news article together with the computed real market time-series features for ticker ${safeSymbol}.

Article:
- Title: "${params.title.trim()}"
- Summary: "${String(params.summary).slice(0, 800)}"
- Published: "${String(params.pubDate)}"

Computed Time-Series Features (${safeSymbol}):
${features ? JSON.stringify(features, null, 2) : 'Unavailable'}

Determine:
1. headlineSentiment: BULLISH, BEARISH, or NEUTRAL
2. catalystType: concise category (e.g. EARNINGS, MACRO_POLICY, GEOPOLITICAL, REGULATORY, SECTOR_TECH, COMMODITIES, MARKET_FLOW)
3. marketTrend: BULLISH, BEARISH, or SIDEWAYS based on the time-series trend & headline catalyst
4. timeSeriesAlignment: ALIGNED (headline matches current price/SMA20 trend), DIVERGENT (headline opposes current trend), or NEUTRAL
5. confidence: integer 50-99
6. volatilityScore: integer 0-100
7. rationale: concise 1-2 sentence explanation citing specific time-series stats (return %, SMA20 delta, realized volatility) and the article catalyst.`;

      const aiResponse = await aiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headlineSentiment: {
                type: Type.STRING,
                description: 'One of BULLISH, BEARISH, NEUTRAL',
              },
              catalystType: {
                type: Type.STRING,
                description: 'Primary catalyst category',
              },
              marketTrend: {
                type: Type.STRING,
                description: 'One of BULLISH, BEARISH, SIDEWAYS',
              },
              timeSeriesAlignment: {
                type: Type.STRING,
                description: 'One of ALIGNED, DIVERGENT, NEUTRAL',
              },
              confidence: {
                type: Type.NUMBER,
                description: 'Confidence score 50-99',
              },
              volatilityScore: {
                type: Type.NUMBER,
                description: 'Predicted volatility score 0-100',
              },
              rationale: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence quantitative rationale',
              },
            },
            required: [
              'headlineSentiment',
              'catalystType',
              'marketTrend',
              'timeSeriesAlignment',
              'confidence',
              'volatilityScore',
              'rationale',
            ],
          },
        },
      });

      const rawJson = (aiResponse.text ?? '').trim();
      if (rawJson) {
        const parsed = JSON.parse(rawJson);
        geminiCooldown.recordGeminiSuccess();
        trendAnalysis = {
          headlineSentiment:
            parsed.headlineSentiment === 'BULLISH' || parsed.headlineSentiment === 'BEARISH'
              ? parsed.headlineSentiment
              : 'NEUTRAL',
          catalystType: String(parsed.catalystType || 'MARKET_FLOW'),
          marketTrend:
            parsed.marketTrend === 'BULLISH' || parsed.marketTrend === 'BEARISH'
              ? parsed.marketTrend
              : 'SIDEWAYS',
          timeSeriesAlignment:
            parsed.timeSeriesAlignment === 'ALIGNED' || parsed.timeSeriesAlignment === 'DIVERGENT'
              ? parsed.timeSeriesAlignment
              : 'NEUTRAL',
          confidence: Math.min(99, Math.max(50, Number(parsed.confidence) || 70)),
          volatilityScore: Math.min(100, Math.max(0, Number(parsed.volatilityScore) || 60)),
          rationale: String(parsed.rationale || ''),
          targetSymbol: safeSymbol,
          analysisSource: 'GEMINI',
          model: 'gemini-4-hydrogen',
          analyzedAt: new Date().toISOString(),
          features,
        };
      }
    } catch (err) {
      const recorded = geminiCooldown.recordGeminiFailure(err);
      quotaExceeded = recorded.parsed.isQuotaOrRateLimited || recorded.parsed.isFallbackEligible;
      notice = recorded.parsed.friendlyMessage;
      if (recorded.shouldLogOnce) {
        console.info(`[NewsPulse] Gemini fallback enabled: ${recorded.parsed.friendlyMessage}`);
      } else if (!recorded.enteredCooldown) {
        console.info(`[NewsPulse] Gemini article trend fallback: ${recorded.parsed.friendlyMessage}`);
      }
    }
  }

  if (!trendAnalysis) {
    trendAnalysis = {
      ...computeDeterministicArticleTrend({
        title: params.title.trim(),
        summary: String(params.summary),
        features,
      }),
      targetSymbol: safeSymbol,
    };
  } else if (!trendAnalysis.targetSymbol) {
    trendAnalysis.targetSymbol = safeSymbol;
  }

  setBoundedMapEntry(trendMemoryCache, memKey, trendAnalysis, MAX_TREND_CACHE);
  setBoundedMapEntry(trendMemoryCache, trendCacheKey(safeArticleId, safeSymbol), trendAnalysis, MAX_TREND_CACHE);
  await upsertTrendAnalysis({
    cacheKey,
    articleId: safeArticleId,
    symbol: safeSymbol,
    model: trendAnalysis.model || 'deterministic-timeseries-v1',
    analysisSource: trendAnalysis.analysisSource || 'TIME_SERIES_FALLBACK',
    trendAnalysis,
    features,
  }).catch((dbErr) => {
    console.warn('Trend analysis DB upsert skipped:', dbErr instanceof Error ? dbErr.message : dbErr);
  });

  return {
    cached: false,
    articleId: safeArticleId,
    symbol: safeSymbol,
    trendAnalysis,
    features,
    quotaExceeded,
    notice,
  };
}

async function assertResolvedPublicHost(urlObj: URL): Promise<string> {
  if (!isAllowedFinancialHost(urlObj.hostname)) {
    throw new Error('URL domain is not in the trusted financial news allowlist.');
  }
  if (isBlockedPrivateHostOrIp(urlObj.hostname)) {
    throw new Error('Private or internal hostnames cannot be fetched.');
  }
  const records = await dns.lookup(urlObj.hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve target hostname.');
  }
  for (const rec of records) {
    if (isBlockedPrivateHostOrIp(rec.address)) {
      throw new Error('Target host resolved to a restricted internal IP address.');
    }
  }
  return urlObj.hostname.toLowerCase();
}

async function fetchPublicArticleMetadataWithFallback(rawUrl: string): Promise<{
  finalUrl: string;
  extractedTitle: string;
  extractedSummary: string;
  extractedSiteName: string;
  extractionStatus: 'EXTRACTED' | 'FALLBACK';
  extractionMessage: string;
}> {
  const checked = validatePublicHttpUrl(rawUrl);
  if (!checked.ok) {
    throw new Error(checked.error);
  }

  let currentUrl = checked.url;
  try {
    for (let hop = 0; hop < 3; hop++) {
      const verifiedHost = await assertResolvedPublicHost(currentUrl);
      // Pin outbound fetch strictly to HTTPS on the allowlisted, DNS-verified hostname
      const pinnedUrl = new URL(
        `${currentUrl.pathname}${currentUrl.search}`,
        `https://${verifiedHost}`
      );
      if (!isAllowedFinancialHost(pinnedUrl.hostname)) {
        throw new Error('URL domain is not in the trusted financial news allowlist.');
      }
      const upstreamRes = await fetch(pinnedUrl.href, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; NewsPulse/5.0)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(6_000),
      });

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        const loc = upstreamRes.headers.get('location');
        if (!loc) break;
        const nextChecked = validatePublicHttpUrl(new URL(loc, pinnedUrl).toString());
        if (!nextChecked.ok) {
          throw new Error('Redirect pointed to a restricted or invalid URL.');
        }
        currentUrl = nextChecked.url;
        continue;
      }

      if (!upstreamRes.ok) {
        return {
          finalUrl: pinnedUrl.toString(),
          extractedTitle: '',
          extractedSummary: '',
          extractedSiteName: pinnedUrl.hostname.replace(/^www\./i, ''),
          extractionStatus: 'FALLBACK',
          extractionMessage: `Target site returned HTTP ${upstreamRes.status}; injected story using URL & provided details.`,
        };
      }

      const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('text/html') && !contentType.includes('text/plain') && !contentType.includes('xml')) {
        return {
          finalUrl: pinnedUrl.toString(),
          extractedTitle: '',
          extractedSummary: '',
          extractedSiteName: pinnedUrl.hostname.replace(/^www\./i, ''),
          extractionStatus: 'FALLBACK',
          extractionMessage: 'Target URL was not an HTML article; injected story using URL & provided details.',
        };
      }

      // Bounded read (<= 512 KB) to prevent oversized responses
      const reader = upstreamRes.body?.getReader();
      let html = '';
      if (reader) {
        const decoder = new TextDecoder();
        let bytesRead = 0;
        while (bytesRead < 512 * 1024) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          bytesRead += value.byteLength;
          html += decoder.decode(value, { stream: true });
        }
        try {
          await reader.cancel();
        } catch {
          // Ignore cancel error
        }
      } else {
        html = (await upstreamRes.text()).slice(0, 512 * 1024);
      }

      // Sanitize untrusted remote HTML with sanitize-html before linear metadata extraction
      const sanitizedRemoteHtml = sanitizeHtml(html, {
        allowedTags: ['html', 'head', 'body', 'meta', 'title', 'p'],
        allowedAttributes: { meta: ['property', 'name', 'content'] },
        nonTextTags: ['script', 'style', 'noscript', 'svg', 'iframe', 'textarea', 'option'],
      });
      const meta = extractArticleMetadataFromHtml(sanitizedRemoteHtml, pinnedUrl.toString());
      if (meta.title || meta.summary) {
        return {
          finalUrl: pinnedUrl.toString(),
          extractedTitle: meta.title,
          extractedSummary: meta.summary,
          extractedSiteName: meta.siteName,
          extractionStatus: 'EXTRACTED',
          extractionMessage: `Extracted metadata from ${meta.siteName || pinnedUrl.hostname}.`,
        };
      }

      return {
        finalUrl: currentUrl.toString(),
        extractedTitle: '',
        extractedSummary: '',
        extractedSiteName: currentUrl.hostname.replace(/^www\./i, ''),
        extractionStatus: 'FALLBACK',
        extractionMessage: 'Page metadata could not be parsed cleanly; injected story using URL & fallback details.',
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch target URL';
    if (msg.includes('restricted') || msg.includes('Private') || msg.includes('protocol')) {
      throw err;
    }
    return {
      finalUrl: currentUrl.toString(),
      extractedTitle: '',
      extractedSummary: '',
      extractedSiteName: currentUrl.hostname.replace(/^www\./i, ''),
      extractionStatus: 'FALLBACK',
      extractionMessage: `Target site unreachable or blocked (${msg}); injected story using URL & fallback details.`,
    };
  }

  return {
    finalUrl: currentUrl.toString(),
    extractedTitle: '',
    extractedSummary: '',
    extractedSiteName: currentUrl.hostname.replace(/^www\./i, ''),
    extractionStatus: 'FALLBACK',
    extractionMessage: 'Too many redirects; injected story using URL & fallback details.',
  };
}

// Per-Article + Time Series Market Trend Analysis Endpoint (cached & deduplicated in Cloud SQL)
app.post('/api/news/analyze-trend', expensiveActionLimiter, requireJsonContentType, async (req, res) => {
  try {
    const {
      articleId,
      title,
      summary = '',
      pubDate = '',
      symbol = 'SPY',
      yahooSymbol,
      forceRefresh = false,
    } = req.body ?? {};

    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ ok: false, error: 'Article title is required' });
    }
    const cleanTitle = title.trim().slice(0, 300);
    const cleanSummary = typeof summary === 'string' ? summary.trim().slice(0, 2000) : '';
    const cleanPubDate =
      typeof pubDate === 'string' && pubDate.trim() && !Number.isNaN(Date.parse(pubDate))
        ? new Date(pubDate).toISOString()
        : '';

    let safeSymbolPreview = 'SPY';
    try {
      safeSymbolPreview = validateSymbol(
        typeof symbol === 'string' && symbol.trim() ? symbol.trim() : 'SPY'
      );
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid ticker symbol' });
    }

    let safeYahooSymbol: string | undefined;
    if (typeof yahooSymbol === 'string' && yahooSymbol.trim()) {
      try {
        safeYahooSymbol = validateSymbol(yahooSymbol.trim());
      } catch {
        return res.status(400).json({ ok: false, error: 'Invalid yahooSymbol' });
      }
    }

    let safeArticleId: string;
    if (typeof articleId === 'string' && articleId.trim()) {
      const candidate = articleId.trim();
      if (!/^[a-zA-Z0-9._:-]{1,128}$/.test(candidate)) {
        return res.status(400).json({ ok: false, error: 'Invalid articleId format' });
      }
      safeArticleId = candidate;
    } else {
      const hash = crypto
        .createHash('sha256')
        .update(`${safeSymbolPreview}:${cleanTitle}`)
        .digest('hex')
        .slice(0, 16);
      safeArticleId = `article-${safeSymbolPreview}-${hash}`;
    }

    const analyzed = await computeAndCacheArticleTrend({
      articleId: safeArticleId,
      title: cleanTitle,
      summary: cleanSummary,
      pubDate: cleanPubDate,
      symbol: safeSymbolPreview,
      yahooSymbol: safeYahooSymbol,
      forceRefresh: Boolean(forceRefresh),
    });

    return res.json({
      ok: true,
      ...analyzed,
    });
  } catch (error) {
    console.error('Error in /api/news/analyze-trend:', error);
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to analyze article trend',
    });
  }
});

// Manual News Injection Endpoint (Authenticated + SSRF Guard + Rate Limited)
app.post('/api/news/inject', expensiveActionLimiter, requireJsonContentType, requireAuthOrAdminToken, async (req: AuthRequest, res) => {
  try {
    const {
      mode = 'text',
      headline = '',
      body = '',
      url = '',
      source = '',
      sector = '',
      tickers = '',
    } = req.body ?? {};

    let resolvedHeadline = typeof headline === 'string' ? headline.trim().slice(0, 300) : '';
    let resolvedSummary = typeof body === 'string' ? body.trim().slice(0, 4000) : '';
    let resolvedSource = typeof source === 'string' ? source.trim().slice(0, 100) : '';
    let resolvedUrl: string | undefined;
    let extractionStatus: 'DIRECT' | 'EXTRACTED' | 'FALLBACK' = 'DIRECT';
    let extractionMessage = 'Custom article scored and indexed into NewsPulse feed.';

    if (mode === 'url') {
      const urlCheck = validatePublicHttpUrl(typeof url === 'string' ? url : '');
      if (!urlCheck.ok) {
        return res.status(400).json({ ok: false, error: urlCheck.error });
      }

      try {
        const fetchedMeta = await fetchPublicArticleMetadataWithFallback(urlCheck.url.toString());
        resolvedUrl = fetchedMeta.finalUrl;
        extractionStatus = fetchedMeta.extractionStatus;
        extractionMessage = fetchedMeta.extractionMessage;

        if (!resolvedHeadline) {
          resolvedHeadline =
            fetchedMeta.extractedTitle || deriveFallbackHeadlineFromUrl(resolvedUrl);
        }
        if (!resolvedSummary) {
          resolvedSummary =
            fetchedMeta.extractedSummary ||
            `External market intelligence injected from ${fetchedMeta.extractedSiteName || urlCheck.url.hostname}: ${resolvedUrl}`;
        }
        if (!resolvedSource && fetchedMeta.extractedSiteName) {
          resolvedSource = `${fetchedMeta.extractedSiteName} · CUSTOM WIRE`;
        }
      } catch (guardErr) {
        return res.status(400).json({
          ok: false,
          error: guardErr instanceof Error ? guardErr.message : 'Invalid or restricted article URL.',
        });
      }
    } else {
      if (!resolvedHeadline || !resolvedSummary) {
        return res.status(400).json({
          ok: false,
          error: 'Both Headline and Article / News Body are required in text injection mode.',
        });
      }
    }

    const now = new Date();
    const baseItem = buildManualNewsItem({
      headline: resolvedHeadline,
      summary: resolvedSummary,
      source: resolvedSource || undefined,
      sector: typeof sector === 'string' ? sector.trim() : undefined,
      tickers,
      url: resolvedUrl,
      now,
    });

    const primaryAffected = baseItem.affectedTickers[0];
    const primarySym = baseItem.targetSymbol || primaryAffected?.symbol || 'SPY';
    const trendRes = await computeAndCacheArticleTrend({
      articleId: baseItem.id,
      title: baseItem.headline,
      summary: baseItem.summary,
      pubDate: baseItem.pubDate || now.toISOString(),
      symbol: primarySym,
      yahooSymbol: primaryAffected?.isExternal ? primaryAffected.yahooSymbol : undefined,
    });

    const scoredItem = {
      ...baseItem,
      volatilityScore: Math.round(
        Math.max(baseItem.volatilityScore, trendRes.trendAnalysis.volatilityScore)
      ),
      trendAnalysis: trendRes.trendAnalysis,
    };

    const pubMap = new Map<string, string>();
    if (scoredItem.pubDate) pubMap.set(scoredItem.id, scoredItem.pubDate);
    await persistYahooArticles([scoredItem], pubMap).catch((dbErr) => {
      console.warn('Manual article persistence skipped:', dbErr instanceof Error ? dbErr.message : dbErr);
    });

    return res.json({
      ok: true,
      item: scoredItem,
      extractionStatus,
      extractionMessage,
    });
  } catch (error) {
    console.error('Error in /api/news/inject:', error);
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to inject manual news item',
    });
  }
});

app.delete('/api/news/manual/:articleId', expensiveActionLimiter, requireAuthOrAdminToken, async (req: AuthRequest, res) => {
  const articleId = typeof req.params.articleId === 'string' ? req.params.articleId.trim() : '';
  if (!articleId.startsWith('manual-') || !/^[a-z0-9-]+$/i.test(articleId)) {
    return res.status(400).json({ ok: false, error: 'Invalid manual article ID' });
  }
  await deletePersistedManualArticle(articleId);
  for (const key of trendMemoryCache.keys()) {
    if (key === articleId || key.startsWith(`${articleId}:`)) {
      trendMemoryCache.delete(key);
    }
  }
  return res.json({ ok: true, articleId });
});

// Endpoint to analyze custom or breaking headlines using AI + Quantitative Algorithm
app.post('/api/analyze-headline', expensiveActionLimiter, requireJsonContentType, async (req, res) => {
  try {
    const { headline, summary = '' } = req.body ?? {};
    if (typeof headline !== 'string' || !headline.trim()) {
      return res.status(400).json({ ok: false, error: 'Headline is required' });
    }
    const safeHeadline = headline.trim().slice(0, 300);
    const safeSummary = typeof summary === 'string' ? summary.trim().slice(0, 1500) : '';

    const algoResult = analyzeMarketHeadline(safeHeadline, safeSummary);

    let headlineQuotaExceeded = false;
    let headlineNotice: string | undefined;
    const headlineCooldown = geminiCooldown.shouldSkipGemini();

    if (aiClient && headlineCooldown.skip) {
      headlineQuotaExceeded = headlineCooldown.quotaExceeded || true;
      headlineNotice = headlineCooldown.notice ?? undefined;
    } else if (aiClient) {
      try {
        const prompt = `You are a Bloomberg Terminal senior quantitative market strategist and algorithmic trading engine.
Analyze this breaking market news:
Headline: "${safeHeadline}"
Context: "${safeSummary}"
Respond in valid JSON matching the algorithmic assessment structure.`;

        const response = await aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        });

        if (response.text) {
          const parsed = JSON.parse(response.text);
          geminiCooldown.recordGeminiSuccess();
          return res.json({
            success: true,
            source: 'GEMINI_QUANT_MODEL',
            data: {
              ...algoResult,
              ...parsed,
            },
          });
        }
      } catch (geminiError) {
        const recorded = geminiCooldown.recordGeminiFailure(geminiError);
        headlineQuotaExceeded = recorded.parsed.isQuotaOrRateLimited || recorded.parsed.isFallbackEligible;
        headlineNotice = recorded.parsed.friendlyMessage;
        if (recorded.shouldLogOnce) {
          console.info(`[NewsPulse] Gemini fallback enabled: ${recorded.parsed.friendlyMessage}`);
        } else if (!recorded.enteredCooldown) {
          console.info(`[NewsPulse] Gemini headline fallback: ${recorded.parsed.friendlyMessage}`);
        }
      }
    }

    return res.json({
      success: true,
      source: 'ALGORITHMIC_QUANT_ENGINE',
      quotaExceeded: headlineQuotaExceeded,
      notice: headlineNotice,
      data: algoResult,
    });
  } catch (error) {
    console.error('Error analyzing news headline:', error);
    return res.status(500).json({ ok: false, error: 'Failed to analyze news' });
  }
});

// Endpoint for deep geopolitical country risk analysis
app.post('/api/geopolitical-impact', expensiveActionLimiter, requireJsonContentType, async (req, res) => {
  try {
    const { countryName, countryCode, activeEvents } = req.body ?? {};
    if (typeof countryName !== 'string' || !countryName.trim()) {
      return res.status(400).json({ ok: false, error: 'Country name is required' });
    }
    const safeCountryName = countryName.trim().slice(0, 100);
    const safeCountryCode = typeof countryCode === 'string' ? countryCode.trim().slice(0, 16) : 'N/A';
    const safeEvents = Array.isArray(activeEvents) ? activeEvents.slice(0, 10) : [];

    let geoQuotaExceeded = false;
    let geoNotice: string | undefined;
    const geoCooldown = geminiCooldown.shouldSkipGemini();

    if (aiClient && geoCooldown.skip) {
      geoQuotaExceeded = geoCooldown.quotaExceeded || true;
      geoNotice = geoCooldown.notice ?? undefined;
    } else if (aiClient) {
      try {
        const prompt = `You are a Bloomberg Sovereign & Geopolitical Risk Analyst.
Analyze geopolitical tension and macroeconomic developments for: ${safeCountryName} (${safeCountryCode || 'N/A'}).
Active events: ${JSON.stringify(safeEvents).slice(0, 1500)}
Respond in JSON only with transmissionMechanism, riskRating, riskScore, topBeneficiarySector, topVulnerableSector, actionablePicks.`;

        const response = await aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        });

        if (response.text) {
          const parsed = JSON.parse(response.text);
          geminiCooldown.recordGeminiSuccess();
          return res.json({ success: true, source: 'GEMINI_GEO_RISK', data: parsed });
        }
      } catch (e) {
        const recorded = geminiCooldown.recordGeminiFailure(e);
        geoQuotaExceeded = recorded.parsed.isQuotaOrRateLimited || recorded.parsed.isFallbackEligible;
        geoNotice = recorded.parsed.friendlyMessage;
        if (recorded.shouldLogOnce) {
          console.info(`[NewsPulse] Gemini fallback enabled: ${recorded.parsed.friendlyMessage}`);
        } else if (!recorded.enteredCooldown) {
          console.info(`[NewsPulse] Gemini geo risk fallback: ${recorded.parsed.friendlyMessage}`);
        }
      }
    }

    return res.json({
      success: true,
      source: 'ALGORITHMIC_GEO_RISK',
      quotaExceeded: geoQuotaExceeded,
      notice: geoNotice,
      data: {
        transmissionMechanism: `Geopolitical friction in ${safeCountryName} affects supply chain logistics, commodity pricing, and sovereign risk premiums across US equities.`,
        riskRating: 'ELEVATED',
        riskScore: 76,
        topBeneficiarySector: 'Aerospace & Defense / Energy',
        topVulnerableSector: 'Multinational Tech & Global Transports',
        actionablePicks: [
          { symbol: 'LMT', action: 'STRONG BUY', delta: '+6.2%', thesis: 'Defense procurement budget acceleration.' },
          { symbol: 'SPY', action: 'HOLD', delta: '-0.8%', thesis: 'Transient macro volatility absorption.' },
        ],
      },
    });
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to process geopolitical impact' });
  }
});

// Ensure every unmatched /api/* route and Express API error returns JSON (never Vite/SPA HTML)
app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'API endpoint not found' });
});

app.use(
  '/api',
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('Unhandled /api error:', err);
    res.status(500).json({
      ok: false,
      error: 'Internal API error',
    });
  }
);

// Setup Vite middleware or static serving
async function startServer() {
  const isDev = process.env.NODE_ENV !== 'production';

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', staticSpaLimiter, (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[NewsPulse] Server running on http://0.0.0.0:${port}`);
  });
}

startServer();
