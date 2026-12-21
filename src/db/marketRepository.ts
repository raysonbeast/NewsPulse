/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { desc, eq, gte, inArray, like, or } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  finnhubQuotes,
  geminiSignals,
  newsArticles,
} from '../db/schema.ts';
import { NewsItem } from '../utils/volatilityEngine.ts';
import { normalizeHeadlineKey, normalizeNewsUrlKey } from '../utils/yahooRss.ts';
import { ArticleTrendAnalysis, RealQuoteSnapshot, TimeSeriesFeatures } from '../utils/timeSeriesEngine.ts';
import { FinnhubQuote, GeminiFinnhubAnalysis } from '../utils/finnhubQuote.ts';
import {
  filterTrailing14Days,
  FOURTEEN_DAYS_MS,
  HistoricalNewsSignalInput,
  HistoricalPricePoint,
  parseTimestampMs,
} from '../utils/stochasticSignalEngine.ts';

export async function persistYahooArticles(
  items: NewsItem[],
  pubDateMap: Map<string, string> = new Map()
): Promise<void> {
  if (!isDatabaseConfigured() || items.length === 0) return;
  try {
    for (const item of items) {
      const urlKey = normalizeNewsUrlKey(item.url);
      const headlineKey = normalizeHeadlineKey(item.headline);
      if (!headlineKey) continue;

      try {
        await db
          .insert(newsArticles)
          .values({
            articleId: item.id,
            guid: item.guid ?? null,
            url: item.url ?? null,
            urlKey: urlKey ?? null,
            headlineKey,
            title: item.headline,
            summary: item.summary,
            source: item.source,
            pubDate: pubDateMap.get(item.id) ?? null,
            primarySymbol: item.targetSymbol,
            primarySector: item.primarySector,
            impact: item.impact,
            impactScore: Math.round(item.impactScore),
            volatilityScore: Math.round(item.volatilityScore),
            primaryAction: item.primaryAction,
            payloadJson: item as unknown as Record<string, unknown>,
          })
          .onConflictDoNothing();
      } catch (innerErr) {
        // Unique url_key or headline_key conflict on differently hashed GUID is expected deduplication
        console.debug('Skipped duplicate article insert:', innerErr instanceof Error ? innerErr.message : innerErr);
      }
    }
  } catch (error) {
    console.error('Database persistence failed in persistYahooArticles:', error);
    throw new Error('Failed to persist news articles.', { cause: error });
  }
}

export async function getRecentPersistedYahooArticles(limit = 40): Promise<NewsItem[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const rows = await db
      .select({ payloadJson: newsArticles.payloadJson })
      .from(newsArticles)
      .where(like(newsArticles.articleId, 'yahoo-rss-%'))
      .orderBy(desc(newsArticles.fetchedAt))
      .limit(limit);
    return rows
      .map((r) => r.payloadJson as unknown as NewsItem)
      .filter((item) => item && typeof item.id === 'string');
  } catch (error) {
    console.error('Database query failed in getRecentPersistedYahooArticles:', error);
    throw new Error('Failed to load cached news articles.', { cause: error });
  }
}

export async function getRecentPersistedVerifiedArticles(limit = 80): Promise<NewsItem[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const rows = await db
      .select({ payloadJson: newsArticles.payloadJson })
      .from(newsArticles)
      .where(
        or(
          like(newsArticles.articleId, 'yahoo-rss-%'),
          like(newsArticles.articleId, 'cnbc-rss-%'),
          like(newsArticles.articleId, 'ft-rss-%'),
          like(newsArticles.articleId, 'wsj-rss-%')
        )
      )
      .orderBy(desc(newsArticles.fetchedAt))
      .limit(limit);
    return rows
      .map((r) => r.payloadJson as unknown as NewsItem)
      .filter((item) => item && typeof item.id === 'string');
  } catch (error) {
    console.error('Database query failed in getRecentPersistedVerifiedArticles:', error);
    return [];
  }
}

export async function getPersistedManualArticles(limit = 20): Promise<NewsItem[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const rows = await db
      .select({ payloadJson: newsArticles.payloadJson })
      .from(newsArticles)
      .where(like(newsArticles.articleId, 'manual-%'))
      .orderBy(desc(newsArticles.fetchedAt))
      .limit(limit);
    return rows
      .map((r) => r.payloadJson as unknown as NewsItem)
      .filter((item) => item && typeof item.id === 'string');
  } catch (error) {
    console.error('Database query failed in getPersistedManualArticles:', error);
    return [];
  }
}

export async function deletePersistedManualArticle(articleId: string): Promise<void> {
  if (!isDatabaseConfigured() || !articleId.startsWith('manual-')) return;
  try {
    await db.delete(newsArticles).where(eq(newsArticles.articleId, articleId));
  } catch (error) {
    console.warn('Database delete failed in deletePersistedManualArticle:', error);
  }
}

export async function persistQuoteSnapshot(params: {
  symbol: string;
  finnhubSymbol: string;
  source: 'FINNHUB' | 'YAHOO_FINANCE';
  quote: FinnhubQuote;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    await db.insert(finnhubQuotes).values({
      symbol: params.symbol,
      finnhubSymbol: params.finnhubSymbol,
      source: params.source,
      currentPrice: params.quote.c,
      change: params.quote.d ?? null,
      changePct: params.quote.dp ?? null,
      high: params.quote.h,
      low: params.quote.l,
      open: params.quote.o,
      previousClose: params.quote.pc,
      quoteTimestamp: Math.round(params.quote.t),
      rawJson: params.quote as unknown as Record<string, unknown>,
    });
  } catch (error) {
    console.error('Database persistence failed in persistQuoteSnapshot:', error);
    throw new Error('Failed to persist quote snapshot.', { cause: error });
  }
}

export async function getLatestCachedQuotesBySymbols(
  symbols: string[],
  maxAgeMs = 120_000
): Promise<Record<string, RealQuoteSnapshot>> {
  if (!isDatabaseConfigured() || symbols.length === 0) return {};
  try {
    const upperSymbols = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)));
    if (upperSymbols.length === 0) return {};

    const rows = await db
      .select()
      .from(finnhubQuotes)
      .where(inArray(finnhubQuotes.symbol, upperSymbols))
      .orderBy(desc(finnhubQuotes.fetchedAt))
      .limit(upperSymbols.length * 3);

    const cutoffMs = Date.now() - maxAgeMs;
    const result: Record<string, RealQuoteSnapshot> = {};

    for (const row of rows) {
      const key = row.symbol.toUpperCase();
      if (result[key]) continue;
      if (row.fetchedAt.getTime() < cutoffMs) continue;
      const raw = (row.rawJson ?? {}) as Record<string, unknown>;
      if (row.currentPrice <= 0) continue;

      result[key] = {
        symbol: key,
        yahooSymbol: typeof raw.yahooSymbol === 'string' ? raw.yahooSymbol : row.finnhubSymbol,
        price: Number(row.currentPrice.toFixed(4)),
        change: Number((row.change ?? row.currentPrice - row.previousClose).toFixed(4)),
        changePct: Number(
          (
            row.changePct ??
            (row.previousClose > 0
              ? ((row.currentPrice - row.previousClose) / row.previousClose) * 100
              : 0)
          ).toFixed(2)
        ),
        open: Number(row.open.toFixed(4)),
        high: Number(row.high.toFixed(4)),
        low: Number(row.low.toFixed(4)),
        previousClose: Number(row.previousClose.toFixed(4)),
        volume: typeof raw.volume === 'string' ? raw.volume : 'N/A',
        rawVolume: typeof raw.rawVolume === 'number' ? raw.rawVolume : 0,
        week52High: typeof raw.week52High === 'number' ? raw.week52High : undefined,
        week52Low: typeof raw.week52Low === 'number' ? raw.week52Low : undefined,
        marketState: typeof raw.marketState === 'string' ? raw.marketState : undefined,
        dataStatus:
          raw.dataStatus === 'LIVE' || raw.dataStatus === 'LAST_CLOSE'
            ? raw.dataStatus
            : 'LAST_CLOSE',
        quoteTimestamp: row.quoteTimestamp,
        fetchedAt: row.fetchedAt.toISOString(),
      };
    }

    return result;
  } catch (error) {
    console.error('Database query failed in getLatestCachedQuotesBySymbols:', error);
    return {};
  }
}

export async function persistQuoteSnapshotsBatch(
  snapshots: RealQuoteSnapshot[]
): Promise<void> {
  if (!isDatabaseConfigured() || snapshots.length === 0) return;
  try {
    const valid = snapshots.filter((q) => q && q.symbol && Number.isFinite(q.price) && q.price > 0);
    if (valid.length === 0) return;

    const existing = await getLatestCachedQuotesBySymbols(
      valid.map((q) => q.symbol),
      90_000
    );

    const toInsert = valid.filter((q) => {
      const prev = existing[q.symbol.toUpperCase()];
      if (!prev) return true;
      // Avoid duplicate inserts when quote price & quoteTimestamp have not changed within 90s
      return Math.abs(prev.price - q.price) > 0.0001 || prev.quoteTimestamp !== q.quoteTimestamp;
    });

    if (toInsert.length === 0) return;

    await db.insert(finnhubQuotes).values(
      toInsert.map((q) => ({
        symbol: q.symbol.toUpperCase(),
        finnhubSymbol: q.yahooSymbol || q.symbol.toUpperCase(),
        source: 'YAHOO_FINANCE',
        currentPrice: q.price,
        change: q.change,
        changePct: q.changePct,
        high: q.high,
        low: q.low,
        open: q.open,
        previousClose: q.previousClose,
        quoteTimestamp: Math.round(q.quoteTimestamp || Math.floor(Date.now() / 1000)),
        rawJson: q as unknown as Record<string, unknown>,
      }))
    );
  } catch (error) {
    console.warn(
      'Database batch quote persistence skipped:',
      error instanceof Error ? error.message : error
    );
  }
}

export async function getCachedTrendAnalysis(
  cacheKey: string
): Promise<{
  trendAnalysis: ArticleTrendAnalysis;
  features: TimeSeriesFeatures | null;
} | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(geminiSignals)
      .where(eq(geminiSignals.cacheKey, cacheKey))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const response = row.responseJson as unknown as ArticleTrendAnalysis;
    const features = (row.featuresJson as unknown as TimeSeriesFeatures | null) ?? null;
    return {
      trendAnalysis: {
        ...response,
        targetSymbol: (row.symbol || response?.targetSymbol || '').toUpperCase() || undefined,
        analysisSource: row.analysisSource as 'GEMINI' | 'TIME_SERIES_FALLBACK',
        model: row.model,
        analyzedAt: row.updatedAt.toISOString(),
        features,
      },
      features,
    };
  } catch (error) {
    console.error('Database query failed in getCachedTrendAnalysis:', error);
    throw new Error('Failed to read cached trend analysis.', { cause: error });
  }
}

export async function getCachedTrendMapForArticles(
  articleIds: string[]
): Promise<Record<string, ArticleTrendAnalysis>> {
  if (!isDatabaseConfigured() || articleIds.length === 0) return {};
  try {
    const rows = await db
      .select()
      .from(geminiSignals)
      .where(inArray(geminiSignals.articleId, articleIds));
    const map: Record<string, ArticleTrendAnalysis> = {};
    for (const row of rows) {
      if (!row.articleId) continue;
      const rowSym = (row.symbol || '').toUpperCase();
      const response = row.responseJson as unknown as ArticleTrendAnalysis;
      const features = (row.featuresJson as unknown as TimeSeriesFeatures | null) ?? null;
      const key = rowSym ? `${row.articleId}:${rowSym}` : row.articleId;
      map[key] = {
        ...response,
        targetSymbol: rowSym || response?.targetSymbol || undefined,
        analysisSource: row.analysisSource as 'GEMINI' | 'TIME_SERIES_FALLBACK',
        model: row.model,
        analyzedAt: row.updatedAt.toISOString(),
        features,
      };
    }
    return map;
  } catch (error) {
    console.error('Database query failed in getCachedTrendMapForArticles:', error);
    throw new Error('Failed to load cached trend map.', { cause: error });
  }
}

export async function upsertTrendAnalysis(params: {
  cacheKey: string;
  articleId: string;
  symbol: string;
  model: string;
  analysisSource: 'GEMINI' | 'TIME_SERIES_FALLBACK';
  trendAnalysis: ArticleTrendAnalysis;
  features: TimeSeriesFeatures | null;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    await db
      .insert(geminiSignals)
      .values({
        cacheKey: params.cacheKey,
        signalKind: 'ARTICLE_TREND',
        articleId: params.articleId,
        symbol: params.symbol,
        model: params.model,
        analysisSource: params.analysisSource,
        headlineSentiment: params.trendAnalysis.headlineSentiment,
        catalystType: params.trendAnalysis.catalystType,
        marketTrend: params.trendAnalysis.marketTrend,
        timeSeriesAlignment: params.trendAnalysis.timeSeriesAlignment,
        confidence: params.trendAnalysis.confidence,
        volatilityScore: params.trendAnalysis.volatilityScore,
        rationale: params.trendAnalysis.rationale,
        featuresJson: (params.features ?? null) as unknown as Record<string, unknown> | null,
        responseJson: params.trendAnalysis as unknown as Record<string, unknown>,
      })
      .onConflictDoUpdate({
        target: geminiSignals.cacheKey,
        set: {
          model: params.model,
          analysisSource: params.analysisSource,
          headlineSentiment: params.trendAnalysis.headlineSentiment,
          catalystType: params.trendAnalysis.catalystType,
          marketTrend: params.trendAnalysis.marketTrend,
          timeSeriesAlignment: params.trendAnalysis.timeSeriesAlignment,
          confidence: params.trendAnalysis.confidence,
          volatilityScore: params.trendAnalysis.volatilityScore,
          rationale: params.trendAnalysis.rationale,
          featuresJson: (params.features ?? null) as unknown as Record<string, unknown> | null,
          responseJson: params.trendAnalysis as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database persistence failed in upsertTrendAnalysis:', error);
    throw new Error('Failed to save trend analysis.', { cause: error });
  }
}

export async function getCachedFinnhubQuoteSignal(
  symbol: string,
  quoteTimestamp: number
): Promise<{
  analysis: GeminiFinnhubAnalysis;
  model: string;
  analysisSource: 'GEMINI' | 'TIME_SERIES_FALLBACK';
  analyzedAt: string;
} | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const cacheKey = `quote:${symbol.toUpperCase()}:${Math.round(quoteTimestamp)}`;
    const rows = await db
      .select()
      .from(geminiSignals)
      .where(eq(geminiSignals.cacheKey, cacheKey))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      analysis: row.responseJson as unknown as GeminiFinnhubAnalysis,
      model: row.model,
      analysisSource: row.analysisSource as 'GEMINI' | 'TIME_SERIES_FALLBACK',
      analyzedAt: row.updatedAt.toISOString(),
    };
  } catch {
    return null;
  }
}

export async function persistFinnhubGeminiSignal(params: {
  symbol: string;
  quoteTimestamp: number;
  model: string;
  analysisSource?: 'GEMINI' | 'TIME_SERIES_FALLBACK';
  analysis: GeminiFinnhubAnalysis;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    const cacheKey = `quote:${params.symbol.toUpperCase()}:${Math.round(params.quoteTimestamp)}`;
    const source = params.analysisSource ?? 'GEMINI';
    await db
      .insert(geminiSignals)
      .values({
        cacheKey,
        signalKind: 'FINNHUB_QUOTE',
        articleId: null,
        symbol: params.symbol.toUpperCase(),
        model: params.model,
        analysisSource: source,
        headlineSentiment: params.analysis.action.includes('BUY')
          ? 'BULLISH'
          : params.analysis.action.includes('SHORT')
          ? 'BEARISH'
          : 'NEUTRAL',
        catalystType: params.analysis.intradayRegime,
        marketTrend: params.analysis.action.includes('BUY')
          ? 'BULLISH'
          : params.analysis.action.includes('SHORT')
          ? 'BEARISH'
          : 'SIDEWAYS',
        timeSeriesAlignment: 'NEUTRAL',
        confidence: params.analysis.confidence,
        volatilityScore: params.analysis.volatilityScore,
        rationale: params.analysis.thesis,
        featuresJson: null,
        responseJson: params.analysis as unknown as Record<string, unknown>,
      })
      .onConflictDoUpdate({
        target: geminiSignals.cacheKey,
        set: {
          model: params.model,
          analysisSource: source,
          confidence: params.analysis.confidence,
          volatilityScore: params.analysis.volatilityScore,
          rationale: params.analysis.thesis,
          responseJson: params.analysis as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database persistence failed in persistFinnhubGeminiSignal:', error);
    throw new Error('Failed to save quote analysis.', { cause: error });
  }
}

/**
 * Fetches the single latest cached quote snapshot per symbol stored in PostgreSQL
 * within the trailing 14-day window (zero upstream API calls).
 */
export async function getAllLatestCachedQuotes(
  maxAgeMs = FOURTEEN_DAYS_MS
): Promise<Record<string, RealQuoteSnapshot>> {
  if (!isDatabaseConfigured()) return {};
  try {
    const cutoff = new Date(Date.now() - Math.min(maxAgeMs, FOURTEEN_DAYS_MS));
    const rows = await db
      .select()
      .from(finnhubQuotes)
      .where(gte(finnhubQuotes.fetchedAt, cutoff))
      .orderBy(desc(finnhubQuotes.fetchedAt))
      .limit(2500);

    const result: Record<string, RealQuoteSnapshot> = {};
    for (const row of rows) {
      const key = row.symbol.toUpperCase();
      if (result[key]) continue;
      if (!Number.isFinite(row.currentPrice) || row.currentPrice <= 0) continue;
      const raw = (row.rawJson ?? {}) as Record<string, unknown>;
      result[key] = {
        symbol: key,
        yahooSymbol: typeof raw.yahooSymbol === 'string' ? raw.yahooSymbol : row.finnhubSymbol,
        price: Number(row.currentPrice.toFixed(4)),
        change: Number((row.change ?? row.currentPrice - row.previousClose).toFixed(4)),
        changePct: Number(
          (
            row.changePct ??
            (row.previousClose > 0
              ? ((row.currentPrice - row.previousClose) / row.previousClose) * 100
              : 0)
          ).toFixed(2)
        ),
        open: Number(row.open.toFixed(4)),
        high: Number(row.high.toFixed(4)),
        low: Number(row.low.toFixed(4)),
        previousClose: Number(row.previousClose.toFixed(4)),
        volume: typeof raw.volume === 'string' ? raw.volume : 'N/A',
        rawVolume: typeof raw.rawVolume === 'number' ? raw.rawVolume : 0,
        week52High: typeof raw.week52High === 'number' ? raw.week52High : undefined,
        week52Low: typeof raw.week52Low === 'number' ? raw.week52Low : undefined,
        marketState: typeof raw.marketState === 'string' ? raw.marketState : undefined,
        dataStatus: 'LAST_CLOSE',
        quoteTimestamp: row.quoteTimestamp,
        fetchedAt: row.fetchedAt.toISOString(),
      };
    }
    return result;
  } catch (error) {
    console.warn(
      'Database query skipped in getAllLatestCachedQuotes:',
      error instanceof Error ? error.message : error
    );
    return {};
  }
}

/**
 * Fetches real persisted news records strictly within the trailing 14-day window
 * for deterministic EMA sentiment decay & conflict resolution.
 */
export async function getTrailing14DayNewsSignals(
  limit = 500,
  nowMs: number = Date.now()
): Promise<HistoricalNewsSignalInput[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const cutoff = new Date(nowMs - FOURTEEN_DAYS_MS);
    const rows = await db
      .select({
        articleId: newsArticles.articleId,
        primarySymbol: newsArticles.primarySymbol,
        title: newsArticles.title,
        source: newsArticles.source,
        pubDate: newsArticles.pubDate,
        volatilityScore: newsArticles.volatilityScore,
        payloadJson: newsArticles.payloadJson,
        fetchedAt: newsArticles.fetchedAt,
      })
      .from(newsArticles)
      .where(gte(newsArticles.fetchedAt, cutoff))
      .orderBy(desc(newsArticles.fetchedAt))
      .limit(limit);

    const parsed: HistoricalNewsSignalInput[] = [];
    for (const row of rows) {
      const payload = (row.payloadJson ?? {}) as Partial<NewsItem>;
      // Prefer real article pubDate when available so stale republished stories > 14 days are strictly discarded
      const timestampMs =
        parseTimestampMs(row.pubDate) ??
        parseTimestampMs(payload.pubDate) ??
        parseTimestampMs(row.fetchedAt);
      if (!timestampMs) continue;

      const affectedSymbols = Array.isArray(payload.affectedTickers)
        ? payload.affectedTickers
            .map((t) => (t?.symbol || '').trim().toUpperCase())
            .filter(Boolean)
        : [];
      const primary = (row.primarySymbol || payload.targetSymbol || '').trim().toUpperCase();
      const allSymbols = Array.from(new Set([primary, ...affectedSymbols].filter(Boolean)));
      if (allSymbols.length === 0) continue;

      const sentimentScore =
        typeof payload.sentimentScore === 'number' && Number.isFinite(payload.sentimentScore)
          ? payload.sentimentScore
          : payload.primaryAction?.includes('BUY')
          ? 0.55
          : payload.primaryAction?.includes('SHORT')
          ? -0.55
          : 0;

      parsed.push({
        id: row.articleId,
        symbol: primary || allSymbols[0],
        symbols: allSymbols,
        sentimentScore,
        volatilityScore:
          typeof row.volatilityScore === 'number' && Number.isFinite(row.volatilityScore)
            ? row.volatilityScore
            : payload.volatilityScore ?? 55,
        timestampMs,
        headline: row.title,
        source: row.source,
      });
    }

    return filterTrailing14Days(parsed, nowMs);
  } catch (error) {
    console.warn(
      'Database query skipped in getTrailing14DayNewsSignals:',
      error instanceof Error ? error.message : error
    );
    return [];
  }
}

/**
 * Fetches trailing 14-day stored quote price points per symbol (bounded to 24 points/symbol).
 */
export async function getTrailing14DayPriceHistory(
  maxPointsPerSymbol = 24,
  nowMs: number = Date.now()
): Promise<Record<string, HistoricalPricePoint[]>> {
  if (!isDatabaseConfigured()) return {};
  try {
    const cutoff = new Date(nowMs - FOURTEEN_DAYS_MS);
    const rows = await db
      .select({
        symbol: finnhubQuotes.symbol,
        currentPrice: finnhubQuotes.currentPrice,
        quoteTimestamp: finnhubQuotes.quoteTimestamp,
        fetchedAt: finnhubQuotes.fetchedAt,
      })
      .from(finnhubQuotes)
      .where(gte(finnhubQuotes.fetchedAt, cutoff))
      .orderBy(desc(finnhubQuotes.fetchedAt))
      .limit(5000);

    const bySymbol: Record<string, HistoricalPricePoint[]> = {};
    for (const row of rows) {
      if (!Number.isFinite(row.currentPrice) || row.currentPrice <= 0) continue;
      const sym = row.symbol.toUpperCase();
      const ts = parseTimestampMs(row.fetchedAt) ?? parseTimestampMs(row.quoteTimestamp);
      if (!ts) continue;

      if (!bySymbol[sym]) bySymbol[sym] = [];
      if (bySymbol[sym].length < maxPointsPerSymbol) {
        bySymbol[sym].push({ timestampMs: ts, price: Number(row.currentPrice.toFixed(4)) });
      }
    }

    for (const sym of Object.keys(bySymbol)) {
      bySymbol[sym] = filterTrailing14Days(bySymbol[sym], nowMs).sort(
        (a, b) => a.timestampMs - b.timestampMs
      );
    }

    return bySymbol;
  } catch (error) {
    console.warn(
      'Database query skipped in getTrailing14DayPriceHistory:',
      error instanceof Error ? error.message : error
    );
    return {};
  }
}
