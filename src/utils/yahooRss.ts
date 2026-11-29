/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { analyzeMarketHeadline, NewsItem } from './volatilityEngine';

export const YAHOO_RSS_URL = 'https://finance.yahoo.com/news/rssindex';
export const YAHOO_RSS_FEED_CANDIDATES = [
  YAHOO_RSS_URL,
  'https://feeds.finance.yahoo.com/rss/2.0/headline?s=SPY,QQQ,NVDA,AAPL,MSFT,TSLA,XOM,JPM,TSM&region=US&lang=en-US',
  'https://finance.yahoo.com/rss/topstories',
] as const;
export const YAHOO_POLL_INTERVAL_MS = 300_000; // 5 minutes

export interface ParsedYahooRssEntry {
  guid: string;
  title: string;
  summary: string;
  link?: string;
  pubDate: string;
  sourceName: string;
}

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
      if (key.startsWith('utm_') || key === '.tsrc' || key === 'guccounter' || key === 'guce_referrer') {
        parsed.searchParams.delete(key);
      }
    }
    const normalizedPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin.toLowerCase()}${normalizedPath}${parsed.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

function createStableItemId(entry: ParsedYahooRssEntry): string {
  const basis = entry.guid || entry.link || normalizeHeadlineKey(entry.title);
  let hash = 2166136261;
  for (let i = 0; i < basis.length; i++) {
    hash ^= basis.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `yahoo-rss-${(hash >>> 0).toString(36)}`;
}

/**
 * Parses raw Yahoo Finance RSS XML into deduplicated plain-text entries.
 */
export function parseYahooRssXml(xml: string, maxEntries = 30): ParsedYahooRssEntry[] {
  if (!xml || typeof xml !== 'string') return [];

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
    const description = stripHtmlToPlainText(extractXmlTag(itemXml, 'description'));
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

    results.push({
      guid,
      title,
      summary: description || `Yahoo Finance live market wire: ${title}`,
      link,
      pubDate,
      sourceName: rawSource ? `${rawSource} · Yahoo Finance` : 'Yahoo Finance RSS',
    });

    if (results.length >= maxEntries) break;
  }

  return results;
}

export function isYahooNewsItem(item: NewsItem | null | undefined): item is NewsItem {
  if (!item || typeof item !== 'object') return false;
  if (item.feedProvider === 'YAHOO_FINANCE_RSS') return true;
  if (typeof item.id === 'string' && item.id.startsWith('yahoo-rss-')) return true;
  if (typeof item.source === 'string' && item.source.toLowerCase().includes('yahoo finance')) return true;
  return false;
}

export function isManualNewsItem(item: NewsItem | null | undefined): boolean {
  if (!item || typeof item !== 'object') return false;
  return item.feedProvider === 'MANUAL_INJECTION';
}

export function isDisplayableFeedItem(item: NewsItem | null | undefined): item is NewsItem {
  return isYahooNewsItem(item) || isManualNewsItem(item);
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
  return items
    .filter(isDisplayableFeedItem)
    .map((item) => ({
      ...item,
      url: item.url ? sanitizeExternalNewsUrl(item.url) : undefined,
      feedProvider:
        item.feedProvider === 'MANUAL_INJECTION'
          ? ('MANUAL_INJECTION' as const)
          : ('YAHOO_FINANCE_RSS' as const),
    }));
}

/**
 * Converts deduplicated RSS entries into NewsPulse NewsItem intelligence objects.
 */
export function buildYahooNewsItems(
  entries: ParsedYahooRssEntry[],
  now: Date = new Date()
): NewsItem[] {
  return entries.map((entry) => {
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
      id: createStableItemId(entry),
      guid: entry.guid,
      url: entry.link ? sanitizeExternalNewsUrl(entry.link) : undefined,
      feedProvider: 'YAHOO_FINANCE_RSS',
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
      region: 'US',
      sentimentScore: analysis.sentimentScore,
      vixCorrelation: analysis.sentimentScore < 0 ? 0.68 : -0.42,
      liquidityImpact: analysis.impactScore >= 75 ? 'HIGH' : 'MODERATE',
      recommendedHorizon: analysis.volatilityScore >= 80 ? 'Intraday (0-4h)' : '1-2 Days',
      stopLossPct: analysis.stopLossPct,
    };
  });
}

/**
 * Merges incoming Yahoo RSS news items with existing feed items,
 * removing non-Yahoo items and preventing duplicates across polls and refreshes.
 */
export function mergeAndDeduplicateNews(
  existingNews: NewsItem[],
  incomingNews: NewsItem[],
  maxItems = 40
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

  // Surface existing and incoming manual injections alongside fresh incoming Yahoo RSS items
  for (const item of incomingDisplayable.filter(isManualNewsItem)) {
    tryAdd(item);
  }
  for (const item of existingDisplayable.filter(isManualNewsItem)) {
    tryAdd(item);
  }
  for (const item of incomingDisplayable.filter(isYahooNewsItem)) {
    tryAdd(item);
  }
  for (const item of existingDisplayable.filter(isYahooNewsItem)) {
    tryAdd(item);
  }

  return merged.slice(0, maxItems);
}
