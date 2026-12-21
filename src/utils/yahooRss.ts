/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { analyzeMarketHeadline, NewsItem } from './volatilityEngine';
import { canonicalSectorBucket, SectorBucketId } from './sectorGrouping';

export type VerifiedFeedProvider =
  | 'YAHOO_FINANCE_RSS'
  | 'CNBC_RSS'
  | 'FT_RSS'
  | 'WSJ_RSS';

export type NewsFeedProvider = VerifiedFeedProvider | 'MANUAL_INJECTION';

export interface RssFeedSourceConfig {
  id: string;
  provider: VerifiedFeedProvider;
  label: string;
  shortLabel: string;
  category: string;
  url: string;
  paywalled: boolean;
  maxEntries: number;
}

export interface FeedSyncSourceStatus {
  id: string;
  provider: VerifiedFeedProvider;
  label: string;
  category: string;
  ok: boolean;
  count: number;
  paywalled: boolean;
  error?: string;
}

export const YAHOO_RSS_URL = 'https://finance.yahoo.com/news/rssindex';
export const YAHOO_MULTI_SECTOR_RSS_URL =
  'https://feeds.finance.yahoo.com/rss/2.0/headline?s=SPY,QQQ,NVDA,AAPL,MSFT,TSLA,XOM,CVX,JPM,GS,LLY,UNH,LMT,RTX,WMT,COST,F,GM,TSM&region=US&lang=en-US';
export const YAHOO_RSS_FEED_CANDIDATES = [
  YAHOO_RSS_URL,
  YAHOO_MULTI_SECTOR_RSS_URL,
  'https://finance.yahoo.com/rss/topstories',
] as const;

export const VERIFIED_RSS_FEEDS: RssFeedSourceConfig[] = [
  {
    id: 'yahoo-multi-sector',
    provider: 'YAHOO_FINANCE_RSS',
    label: 'Yahoo Finance RSS',
    shortLabel: 'Yahoo Finance',
    category: 'Markets',
    url: YAHOO_MULTI_SECTOR_RSS_URL,
    paywalled: false,
    maxEntries: 20,
  },
  {
    id: 'cnbc-top-news',
    provider: 'CNBC_RSS',
    label: 'CNBC Top News',
    shortLabel: 'CNBC',
    category: 'Top News',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114',
    paywalled: false,
    maxEntries: 15,
  },
  {
    id: 'cnbc-markets',
    provider: 'CNBC_RSS',
    label: 'CNBC Markets',
    shortLabel: 'CNBC',
    category: 'Markets',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664',
    paywalled: false,
    maxEntries: 15,
  },
  {
    id: 'cnbc-economy',
    provider: 'CNBC_RSS',
    label: 'CNBC Economy',
    shortLabel: 'CNBC',
    category: 'Economy',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258',
    paywalled: false,
    maxEntries: 15,
  },
  {
    id: 'cnbc-earnings',
    provider: 'CNBC_RSS',
    label: 'CNBC Earnings',
    shortLabel: 'CNBC',
    category: 'Earnings',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839135',
    paywalled: false,
    maxEntries: 15,
  },
  {
    id: 'ft-world',
    provider: 'FT_RSS',
    label: 'Financial Times World',
    shortLabel: 'FT',
    category: 'World',
    url: 'https://www.ft.com/world?format=rss',
    paywalled: true,
    maxEntries: 12,
  },
  {
    id: 'ft-markets',
    provider: 'FT_RSS',
    label: 'Financial Times Markets',
    shortLabel: 'FT',
    category: 'Markets',
    url: 'https://www.ft.com/markets?format=rss',
    paywalled: true,
    maxEntries: 12,
  },
  {
    id: 'wsj-markets',
    provider: 'WSJ_RSS',
    label: 'Wall Street Journal Markets',
    shortLabel: 'WSJ',
    category: 'Markets',
    url: 'https://feeds.content.dowjones.io/public/rss/RSSMarketsMain',
    paywalled: true,
    maxEntries: 15,
  },
  {
    id: 'wsj-world',
    provider: 'WSJ_RSS',
    label: 'Wall Street Journal World',
    shortLabel: 'WSJ',
    category: 'World News',
    url: 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews',
    paywalled: true,
    maxEntries: 15,
  },
];

export const YAHOO_POLL_INTERVAL_MS = 300_000; // 5 minutes

export interface ParsedYahooRssEntry {
  guid: string;
  title: string;
  summary: string;
  link?: string;
  pubDate: string;
  sourceName: string;
  feedProvider?: VerifiedFeedProvider;
  feedCategory?: string;
  isPaywalled?: boolean;
}

const PROVIDER_ID_PREFIX: Record<VerifiedFeedProvider, string> = {
  YAHOO_FINANCE_RSS: 'yahoo-rss-',
  CNBC_RSS: 'cnbc-rss-',
  FT_RSS: 'ft-rss-',
  WSJ_RSS: 'wsj-rss-',
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeXmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in NAMED_ENTITIES) {
      return NAMED_ENTITIES[lower];
    }
    if (lower.startsWith('#x')) {
      const codePoint = Number.parseInt(lower.slice(2), 16);
      if (Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
        return String.fromCodePoint(codePoint);
      }
      return match;
    }
    if (lower.startsWith('#')) {
      const codePoint = Number.parseInt(lower.slice(1), 10);
      if (Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
        return String.fromCodePoint(codePoint);
      }
      return match;
    }
    return match;
  });
}

export function stripHtmlToPlainText(raw: string): string {
  const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const decoded = decodeXmlEntities(withoutCdata);
  const withoutTags = decoded.replace(/<[^>]*>/g, ' ');
  return decodeXmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

export function sanitizeExternalNewsUrl(rawUrl: string): string | undefined {
  const cleaned = rawUrl.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  if (!cleaned) return undefined;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function extractXmlTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match ? match[1] : '';
}

function truncateSnippet(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const sliced = text.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > maxChars * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function normalizeHeadlineKey(headline: string): string {
  return headline
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeNewsUrlKey(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (
        key.startsWith('utm_') ||
        key === '.tsrc' ||
        key === 'guccounter' ||
        key === 'guce_referrer' ||
        key === 'mod' ||
        key === 'taid' ||
        key === 'ocid'
      ) {
        parsed.searchParams.delete(key);
      }
    }
    const normalizedPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin.toLowerCase()}${normalizedPath}${parsed.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

function createStableItemId(entry: ParsedYahooRssEntry, provider: VerifiedFeedProvider): string {
  const basis = entry.guid || entry.link || normalizeHeadlineKey(entry.title);
  let hash = 2166136261;
  for (let i = 0; i < basis.length; i++) {
    hash ^= basis.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${PROVIDER_ID_PREFIX[provider]}${(hash >>> 0).toString(36)}`;
}

export function getFeedProviderShortLabel(provider?: NewsFeedProvider): string {
  switch (provider) {
    case 'CNBC_RSS':
      return 'CNBC';
    case 'FT_RSS':
      return 'FT';
    case 'WSJ_RSS':
      return 'WSJ';
    case 'MANUAL_INJECTION':
      return 'INJECTED';
    case 'YAHOO_FINANCE_RSS':
    default:
      return 'YAHOO';
  }
}

export function getFeedProviderActionLabel(item: NewsItem): string {
  switch (item.feedProvider) {
    case 'CNBC_RSS':
      return 'READ ON CNBC';
    case 'FT_RSS':
      return 'OPEN ON FINANCIAL TIMES';
    case 'WSJ_RSS':
      return 'OPEN ON WSJ';
    case 'MANUAL_INJECTION':
      return 'OPEN ARTICLE SOURCE';
    case 'YAHOO_FINANCE_RSS':
    default:
      return 'OPEN ON YAHOO FINANCE';
  }
}

export interface ParseRssOptions {
  maxEntries?: number;
  provider?: VerifiedFeedProvider;
  sourceLabel?: string;
  category?: string;
  paywalled?: boolean;
}

/**
 * Parses official RSS XML (Yahoo Finance, CNBC, FT, WSJ) into deduplicated plain-text entries.
 * Never scrapes or fabricates article body text; paywalled snippets are kept concise from RSS metadata.
 */
export function parseRssXml(xml: string, options: ParseRssOptions = {}): ParsedYahooRssEntry[] {
  if (!xml || typeof xml !== 'string') return [];

  const maxEntries = options.maxEntries ?? 30;
  const provider: VerifiedFeedProvider = options.provider ?? 'YAHOO_FINANCE_RSS';
  const paywalled = Boolean(options.paywalled);

  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const seenGuids = new Set<string>();
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const results: ParsedYahooRssEntry[] = [];

  for (const itemXml of itemMatches) {
    const title = stripHtmlToPlainText(extractXmlTag(itemXml, 'title'));
    if (!title) continue;

    const rawLink = extractXmlTag(itemXml, 'link');
    const link = sanitizeExternalNewsUrl(rawLink);
    const rawGuid = stripHtmlToPlainText(extractXmlTag(itemXml, 'guid'));
    const guid = rawGuid || link || normalizeHeadlineKey(title);
    const rawDesc = stripHtmlToPlainText(extractXmlTag(itemXml, 'description'));
    const pubDate = stripHtmlToPlainText(extractXmlTag(itemXml, 'pubDate'));
    const rawSource = stripHtmlToPlainText(extractXmlTag(itemXml, 'source'));

    const normalizedTitle = normalizeHeadlineKey(title);
    const normalizedUrl = normalizeNewsUrlKey(link);
    const normalizedGuid = guid.trim().toLowerCase();

    if (
      seenGuids.has(normalizedGuid) ||
      (normalizedUrl && seenUrls.has(normalizedUrl)) ||
      seenTitles.has(normalizedTitle)
    ) {
      continue;
    }

    seenGuids.add(normalizedGuid);
    if (normalizedUrl) seenUrls.add(normalizedUrl);
    seenTitles.add(normalizedTitle);

    let sourceName: string;
    if (provider === 'YAHOO_FINANCE_RSS') {
      sourceName = rawSource ? `${rawSource} · Yahoo Finance` : options.sourceLabel || 'Yahoo Finance RSS';
    } else if (options.sourceLabel) {
      sourceName = options.sourceLabel;
    } else {
      sourceName = rawSource || getFeedProviderShortLabel(provider);
    }

    const defaultSummary = paywalled
      ? `${sourceName} headline (subscription required for full article).`
      : `${sourceName} live market wire: ${title}`;
    const summary = rawDesc
      ? truncateSnippet(rawDesc, paywalled ? 260 : 380)
      : defaultSummary;

    results.push({
      guid,
      title,
      summary,
      link,
      pubDate,
      sourceName,
      feedProvider: provider,
      feedCategory: options.category,
      isPaywalled: paywalled,
    });

    if (results.length >= maxEntries) break;
  }

  return results;
}

/**
 * Backwards-compatible parser wrapper for Yahoo Finance RSS XML.
 */
export function parseYahooRssXml(xml: string, maxEntries = 30): ParsedYahooRssEntry[] {
  return parseRssXml(xml, {
    maxEntries,
    provider: 'YAHOO_FINANCE_RSS',
    sourceLabel: 'Yahoo Finance RSS',
    paywalled: false,
  });
}

function inferFeedProvider(item: NewsItem | null | undefined): VerifiedFeedProvider | 'MANUAL_INJECTION' | null {
  if (!item || typeof item !== 'object') return null;
  if (
    item.feedProvider === 'YAHOO_FINANCE_RSS' ||
    item.feedProvider === 'CNBC_RSS' ||
    item.feedProvider === 'FT_RSS' ||
    item.feedProvider === 'WSJ_RSS' ||
    item.feedProvider === 'MANUAL_INJECTION'
  ) {
    return item.feedProvider;
  }
  if (typeof item.id === 'string') {
    if (item.id.startsWith('yahoo-rss-')) return 'YAHOO_FINANCE_RSS';
    if (item.id.startsWith('cnbc-rss-')) return 'CNBC_RSS';
    if (item.id.startsWith('ft-rss-')) return 'FT_RSS';
    if (item.id.startsWith('wsj-rss-')) return 'WSJ_RSS';
    if (item.id.startsWith('manual-')) return 'MANUAL_INJECTION';
  }
  if (typeof item.source === 'string') {
    const lower = item.source.toLowerCase();
    if (lower.includes('yahoo finance')) return 'YAHOO_FINANCE_RSS';
    if (lower.includes('cnbc')) return 'CNBC_RSS';
    if (lower.includes('financial times')) return 'FT_RSS';
    if (lower.includes('wall street journal') || lower === 'wsj') return 'WSJ_RSS';
  }
  return null;
}

export function isYahooNewsItem(item: NewsItem | null | undefined): item is NewsItem {
  return inferFeedProvider(item) === 'YAHOO_FINANCE_RSS';
}

export function isVerifiedFeedNewsItem(item: NewsItem | null | undefined): item is NewsItem {
  const provider = inferFeedProvider(item);
  return (
    provider === 'YAHOO_FINANCE_RSS' ||
    provider === 'CNBC_RSS' ||
    provider === 'FT_RSS' ||
    provider === 'WSJ_RSS'
  );
}

export function isManualNewsItem(item: NewsItem | null | undefined): boolean {
  return inferFeedProvider(item) === 'MANUAL_INJECTION';
}

export function isDisplayableFeedItem(item: NewsItem | null | undefined): item is NewsItem {
  return inferFeedProvider(item) !== null;
}

export function filterYahooNewsItems(items: NewsItem[]): NewsItem[] {
  return items
    .filter(isYahooNewsItem)
    .map((item) => ({
      ...item,
      url: item.url ? sanitizeExternalNewsUrl(item.url) : undefined,
      feedProvider: 'YAHOO_FINANCE_RSS' as const,
    }));
}

export function filterFeedNewsItems(items: NewsItem[]): NewsItem[] {
  const results: NewsItem[] = [];
  for (const item of items) {
    const provider = inferFeedProvider(item);
    if (!provider) continue;
    results.push({
      ...item,
      url: item.url ? sanitizeExternalNewsUrl(item.url) : undefined,
      feedProvider: provider,
      isPaywalled: item.isPaywalled ?? (provider === 'FT_RSS' || provider === 'WSJ_RSS'),
    });
  }
  return results;
}

/**
 * Converts deduplicated RSS entries into NewsPulse NewsItem intelligence objects.
 */
export function buildFeedNewsItems(
  entries: ParsedYahooRssEntry[],
  now: Date = new Date(),
  defaultProvider: VerifiedFeedProvider = 'YAHOO_FINANCE_RSS'
): NewsItem[] {
  return entries.map((entry) => {
    const provider: VerifiedFeedProvider = entry.feedProvider ?? defaultProvider;
    const isPaywalled = Boolean(entry.isPaywalled ?? (provider === 'FT_RSS' || provider === 'WSJ_RSS'));
    const parsedTime = entry.pubDate ? Date.parse(entry.pubDate) : NaN;
    const validDate = Number.isFinite(parsedTime) ? new Date(parsedTime) : now;
    const minutesAgo = Number.isFinite(parsedTime)
      ? Math.max(0, Math.round((now.getTime() - parsedTime) / 60_000))
      : 0;

    const analysis = analyzeMarketHeadline(entry.title, entry.summary);
    const urgency: NewsItem['urgency'] =
      analysis.impactScore >= 80
        ? 'BREAKING'
        : analysis.impactScore >= 65
        ? 'URGENT'
        : 'STANDARD';

    return {
      id: createStableItemId(entry, provider),
      guid: entry.guid,
      url: entry.link ? sanitizeExternalNewsUrl(entry.link) : undefined,
      feedProvider: provider,
      feedCategory: entry.feedCategory,
      isPaywalled,
      headline: entry.title,
      summary: entry.summary,
      source: entry.sourceName,
      pubDate: entry.pubDate || validDate.toISOString(),
      timestamp:
        validDate.toLocaleTimeString('en-US', {
          timeZone: 'America/New_York',
          hour12: false,
        }) + ' ET',
      minutesAgo,
      urgency,
      impact: analysis.impact,
      impactScore: analysis.impactScore,
      volatilityScore: analysis.volatilityScore,
      primarySector: analysis.primarySector,
      affectedTickers: analysis.affectedTickers,
      primaryAction: analysis.primaryAction,
      targetSymbol: analysis.targetSymbol,
      isMacroFallback: analysis.isMacroFallback,
      region:
        provider === 'FT_RSS' || (entry.feedCategory || '').toLowerCase().includes('world')
          ? 'GLOBAL'
          : 'US',
      sentimentScore: analysis.sentimentScore,
      vixCorrelation: analysis.sentimentScore < 0 ? 0.68 : -0.42,
      liquidityImpact: analysis.impactScore >= 75 ? 'HIGH' : 'MODERATE',
      recommendedHorizon: analysis.volatilityScore >= 80 ? 'Intraday (0-4h)' : '1-2 Days',
      stopLossPct: analysis.stopLossPct,
    };
  });
}

/**
 * Backwards-compatible builder wrapper for Yahoo Finance RSS entries.
 */
export function buildYahooNewsItems(
  entries: ParsedYahooRssEntry[],
  now: Date = new Date()
): NewsItem[] {
  return buildFeedNewsItems(entries, now, 'YAHOO_FINANCE_RSS');
}

/**
 * Merges incoming verified RSS news items (Yahoo, CNBC, FT, WSJ) and manual injections
 * with existing feed items, filtering out unverified sources and preventing duplicates.
 */
export function mergeAndDeduplicateNews(
  existingNews: NewsItem[],
  incomingNews: NewsItem[],
  maxItems = 80
): NewsItem[] {
  const seenIds = new Set<string>();
  const seenGuids = new Set<string>();
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const merged: NewsItem[] = [];

  const incomingDisplayable = filterFeedNewsItems(incomingNews);
  const existingDisplayable = filterFeedNewsItems(existingNews);
  const existingById = new Map<string, NewsItem>();
  for (const item of existingDisplayable) {
    existingById.set(item.id, item);
  }

  const tryAdd = (item: NewsItem) => {
    const titleKey = normalizeHeadlineKey(item.headline);
    const urlKey = normalizeNewsUrlKey(item.url);
    const guidKey = item.guid ? item.guid.trim().toLowerCase() : null;

    if (
      seenIds.has(item.id) ||
      (guidKey && seenGuids.has(guidKey)) ||
      (urlKey && seenUrls.has(urlKey)) ||
      seenTitles.has(titleKey)
    ) {
      return;
    }

    seenIds.add(item.id);
    if (guidKey) seenGuids.add(guidKey);
    if (urlKey) seenUrls.add(urlKey);
    seenTitles.add(titleKey);

    const prior = existingById.get(item.id);
    merged.push(
      item.trendAnalysis || !prior?.trendAnalysis
        ? item
        : { ...item, trendAnalysis: prior.trendAnalysis }
    );
  };

  for (const item of incomingDisplayable.filter(isManualNewsItem)) {
    tryAdd(item);
  }
  for (const item of existingDisplayable.filter(isManualNewsItem)) {
    tryAdd(item);
  }
  for (const item of incomingDisplayable.filter(isVerifiedFeedNewsItem)) {
    tryAdd(item);
  }
  for (const item of existingDisplayable.filter(isVerifiedFeedNewsItem)) {
    tryAdd(item);
  }

  return merged.slice(0, maxItems);
}

/**
 * Balances ranked news stories so no single sector dominates the top stories.
 * Caps each canonical sector to `maxPerSectorInTop` entries in the first `topN` slots
 * (prioritizing highest-scoring / breaking items within each sector), then fills any
 * remaining top slots with highest-scoring overflow items and interleaves the tail.
 */
export function balanceNewsBySector(
  items: NewsItem[],
  options: {
    topN?: number;
    maxPerSectorInTop?: number;
    scoreFn?: (item: NewsItem) => number;
  } = {}
): NewsItem[] {
  if (items.length <= 1) return [...items];

  const topN = Math.max(1, options.topN ?? 10);
  const maxPerSectorInTop = Math.max(1, options.maxPerSectorInTop ?? 2);
  const scoreFn =
    options.scoreFn ??
    ((item: NewsItem) => item.trendAnalysis?.volatilityScore ?? item.volatilityScore);

  const sorted = [...items].sort((a, b) => {
    const scoreDiff = scoreFn(b) - scoreFn(a);
    if (scoreDiff !== 0) return scoreDiff;
    const impactDiff = b.impactScore - a.impactScore;
    if (impactDiff !== 0) return impactDiff;
    return a.minutesAgo - b.minutesAgo;
  });

  const sectorCount = new Map<SectorBucketId, number>();
  const topSlice: NewsItem[] = [];
  const deferred: NewsItem[] = [];

  for (const item of sorted) {
    const bucket = canonicalSectorBucket(item.primarySector, item.targetSymbol);
    const used = sectorCount.get(bucket) ?? 0;

    if (topSlice.length < topN && used < maxPerSectorInTop) {
      topSlice.push(item);
      sectorCount.set(bucket, used + 1);
    } else {
      deferred.push(item);
    }
  }

  // If fewer than topN were selected due to limited sector diversity, backfill by score
  const remainingAfterTop: NewsItem[] = [];
  for (const item of deferred) {
    if (topSlice.length < topN) {
      topSlice.push(item);
    } else {
      remainingAfterTop.push(item);
    }
  }

  // Round-robin interleave remaining items by canonical sector to keep scrolling diverse
  const queues = new Map<SectorBucketId, NewsItem[]>();
  const bucketOrder: SectorBucketId[] = [];
  for (const item of remainingAfterTop) {
    const bucket = canonicalSectorBucket(item.primarySector, item.targetSymbol);
    if (!queues.has(bucket)) {
      queues.set(bucket, []);
      bucketOrder.push(bucket);
    }
    queues.get(bucket)!.push(item);
  }

  const tail: NewsItem[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const bucket of bucketOrder) {
      const q = queues.get(bucket)!;
      if (q.length > 0) {
        tail.push(q.shift()!);
        added = true;
      }
    }
  }

  return [...topSlice, ...tail];
}
