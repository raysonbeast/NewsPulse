/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MARKET_UNIVERSE_BY_SYMBOL } from '../data/marketUniverse';
import { validateSymbol } from './finnhubQuote';
import {
  AffectedEntity,
  analyzeMarketHeadline,
  NewsItem,
  TradeAction,
} from './volatilityEngine';
import {
  normalizeHeadlineKey,
  sanitizeExternalNewsUrl,
  stripHtmlToPlainText,
} from './yahooRss';

export type ManualInjectionMode = 'text' | 'url';

export interface ManualNewsInjectRequest {
  mode: ManualInjectionMode;
  headline?: string;
  body?: string;
  url?: string;
  source?: string;
  sector?: string;
  tickers?: string | string[];
}

export const DEFAULT_MANUAL_SOURCE = 'MANUAL INJECTION';

export const MANUAL_SECTOR_OPTIONS = [
  'Technology - Semiconductors',
  'Artificial Intelligence & Cloud',
  'Technology - Cloud Computing',
  'Macro - Monetary Policy',
  'Global Equities & Macro',
  'Energy - Crude Oil',
  'Aerospace & Defense',
  'Financials - Banking',
  'Electric Vehicles & Clean Tech',
  'Consumer Discretionary',
  'Healthcare - Pharmaceuticals',
  'Digital Assets & FinTech',
] as const;

/**
 * Parses comma- or whitespace-separated ticker symbols into validated unique symbols (max 6).
 */
export function parseTickerInputList(raw?: string | string[]): string[] {
  if (!raw) return [];
  const tokens = Array.isArray(raw)
    ? raw
    : raw
        .split(/[\s,;]+/)
        .map((t) => t.trim())
        .filter(Boolean);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    const cleaned = token.replace(/^\$/, '').trim();
    if (!cleaned) continue;
    try {
      const safe = validateSymbol(cleaned);
      if (!seen.has(safe)) {
        seen.add(safe);
        unique.push(safe);
      }
    } catch {
      // Ignore malformed ticker entries
    }
    if (unique.length >= 6) break;
  }
  return unique;
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    octets.push(n);
  }
  return octets;
}

/**
 * Blocks loopback, private, link-local, metadata, and internal hostnames/IPs to guard outbound URL fetches.
 */
export function isBlockedPrivateHostOrIp(rawHost: string): boolean {
  const host = rawHost
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');

  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host === 'host.docker.internal'
  ) {
    return true;
  }

  // Strip IPv6 zone ID if present (e.g., fe80::1%eth0)
  const zoneClean = host.split('%')[0];

  // IPv4 literal check
  const ipv4 = parseIpv4Octets(zoneClean);
  if (ipv4) {
    const [a, b] = ipv4;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  // IPv6 literal checks
  if (zoneClean.includes(':')) {
    if (zoneClean === '::' || zoneClean === '::1') return true;
    if (zoneClean.startsWith('::ffff:')) {
      const mappedV4 = zoneClean.slice('::ffff:'.length);
      return isBlockedPrivateHostOrIp(mappedV4);
    }
    const firstHextet = zoneClean.split(':')[0];
    if (firstHextet) {
      const val = Number.parseInt(firstHextet, 16);
      if (Number.isFinite(val)) {
        // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast
        if ((val & 0xfe00) === 0xfc00) return true;
        if ((val & 0xffc0) === 0xfe80) return true;
        if ((val & 0xff00) === 0xff00) return true;
      }
    }
  }

  return false;
}

/**
 * Validates that a user-supplied URL uses http: or https: and does not target local/private infrastructure.
 */
export function validatePublicHttpUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
  const cleaned = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!cleaned) {
    return { ok: false, error: 'Article URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return { ok: false, error: 'Please enter a valid http:// or https:// URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http: and https: article URLs are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs containing embedded credentials are not permitted.' };
  }

  if (isBlockedPrivateHostOrIp(parsed.hostname)) {
    return { ok: false, error: 'Private, loopback, or internal network URLs cannot be fetched.' };
  }

  return { ok: true, url: parsed };
}

function extractMetaTagContent(html: string, attrName: 'property' | 'name', attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]*\\b${attrName}=["']${escaped}["'][^>]*\\bcontent=["']([^"']*)["'][^>]*>`,
    'i'
  );
  const patternB = new RegExp(
    `<meta[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b${attrName}=["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(patternA) || html.match(patternB);
  return match ? stripHtmlToPlainText(match[1]) : '';
}

/**
 * Safely extracts plain-text headline, summary, and site name from raw HTML without keeping markup.
 */
export function extractArticleMetadataFromHtml(
  rawHtml: string,
  sourceUrl: string
): { title: string; summary: string; siteName: string } {
  if (!rawHtml || typeof rawHtml !== 'string') {
    return { title: '', summary: '', siteName: '' };
  }

  const sanitizedHtml = rawHtml
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ');

  const ogTitle = extractMetaTagContent(sanitizedHtml, 'property', 'og:title');
  const twitterTitle = extractMetaTagContent(sanitizedHtml, 'name', 'twitter:title');
  const titleMatch = sanitizedHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const docTitle = titleMatch ? stripHtmlToPlainText(titleMatch[1]) : '';
  const title = (ogTitle || twitterTitle || docTitle).slice(0, 260).trim();

  const ogDesc = extractMetaTagContent(sanitizedHtml, 'property', 'og:description');
  const metaDesc = extractMetaTagContent(sanitizedHtml, 'name', 'description');
  const twitterDesc = extractMetaTagContent(sanitizedHtml, 'name', 'twitter:description');

  const paragraphMatches = Array.from(sanitizedHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi))
    .map((m) => stripHtmlToPlainText(m[1]))
    .filter((p) => p.length >= 45 && !/^cookie|subscribe|sign in|all rights reserved/i.test(p))
    .slice(0, 3);

  const paragraphExcerpt = paragraphMatches.join(' ').trim();
  const baseDesc = (ogDesc || twitterDesc || metaDesc).trim();
  const summary = (
    baseDesc && paragraphExcerpt && !paragraphExcerpt.includes(baseDesc)
      ? `${baseDesc} ${paragraphExcerpt}`
      : baseDesc || paragraphExcerpt
  )
    .slice(0, 900)
    .trim();

  const siteNameMeta = extractMetaTagContent(sanitizedHtml, 'property', 'og:site_name');
  let hostFallback = '';
  try {
    hostFallback = new URL(sourceUrl).hostname.replace(/^www\./i, '');
  } catch {
    hostFallback = '';
  }

  return {
    title,
    summary,
    siteName: siteNameMeta || hostFallback,
  };
}

export function deriveFallbackHeadlineFromUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.replace(/^www\./i, '');
    const slug = parsed.pathname
      .split('/')
      .filter(Boolean)
      .pop()
      ?.replace(/\.(html?|php|aspx?)$/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\b\d{5,}\b/g, '')
      .trim();

    if (slug && slug.length >= 6) {
      const titleSlug = slug.replace(/\b\w/g, (c) => c.toUpperCase());
      return `${host}: ${titleSlug}`.slice(0, 200);
    }
    return `External Market Story (${host})`;
  } catch {
    return 'External Market Intelligence Story';
  }
}

function createManualArticleId(headline: string, url?: string, timestampMs = Date.now()): string {
  const basis = `${url || ''}|${normalizeHeadlineKey(headline)}|${timestampMs}`;
  let hash = 2166136261;
  for (let i = 0; i < basis.length; i++) {
    hash ^= basis.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `manual-${(hash >>> 0).toString(36)}`;
}

function mapUniverseExchange(rawExchange?: string): AffectedEntity['exchange'] {
  if (rawExchange === 'NASDAQ') return 'NASDAQ';
  if (rawExchange === 'NYSE') return 'NYSE';
  if (rawExchange === 'TYO') return 'TYO';
  if (rawExchange === 'HKEX') return 'HKEX';
  if (rawExchange === 'CRYPTO') return 'CRYPTO';
  if (rawExchange === 'FOREX') return 'FOREX';
  return 'NYSE';
}

function mapFollowAction(primaryAction: TradeAction, index: number): TradeAction {
  if (index === 0) return primaryAction;
  if (primaryAction === 'STRONG BUY' || primaryAction === 'BUY') return 'BUY';
  if (primaryAction === 'STRONG SHORT' || primaryAction === 'SHORT') return 'SHORT';
  return 'HOLD';
}

/**
 * Builds and scores a manually injected NewsItem through the NewsPulse volatility engine.
 */
export function buildManualNewsItem(params: {
  headline: string;
  summary: string;
  source?: string;
  sector?: string;
  tickers?: string | string[];
  url?: string;
  now?: Date;
}): NewsItem {
  const now = params.now ?? new Date();
  const cleanHeadline = params.headline.trim();
  const cleanSummary = params.summary.trim() || cleanHeadline;
  const cleanSource = (params.source ?? '').trim() || DEFAULT_MANUAL_SOURCE;
  const sanitizedUrl = params.url ? sanitizeExternalNewsUrl(params.url) : undefined;
  const parsedTickers = parseTickerInputList(params.tickers);

  const analysis = analyzeMarketHeadline(cleanHeadline, cleanSummary);

  const firstMeta = parsedTickers[0] ? MARKET_UNIVERSE_BY_SYMBOL[parsedTickers[0]] : undefined;
  const finalSector =
    (params.sector ?? '').trim() ||
    (parsedTickers.length > 0 && firstMeta?.sector ? firstMeta.sector : analysis.primarySector);

  let affectedTickers: AffectedEntity[] = analysis.affectedTickers;
  let targetSymbol = analysis.targetSymbol;

  if (parsedTickers.length > 0) {
    const manualEntities: AffectedEntity[] = parsedTickers.map((sym, index) => {
      const meta = MARKET_UNIVERSE_BY_SYMBOL[sym];
      const existing = analysis.affectedTickers.find((t) => t.symbol === sym);
      const factor = Math.max(0.45, 1 - index * 0.16);
      return {
        symbol: sym,
        name: meta?.name ?? existing?.name ?? `${sym} (External Ticker)`,
        sector: (params.sector ?? '').trim() || meta?.sector || finalSector,
        exchange: meta ? mapUniverseExchange(meta.exchange) : existing?.exchange ?? 'NYSE',
        action: mapFollowAction(analysis.primaryAction, index),
        confidence: Math.round(
          Math.min(
            96,
            Math.max(58, analysis.impactScore - index * 5 + Math.abs(analysis.sentimentScore) * 18)
          )
        ),
        targetPriceDelta: Number((analysis.targetPriceDelta * factor).toFixed(2)),
        currentPrice: null,
        rationale: `${analysis.primaryAction} signal generated from manual wire targeting ${sym} (${finalSector}).`,
        isExternal: !meta,
        isMacroBenchmark: false,
        matchSource: 'MANUAL',
      };
    });

    const extraAuto = analysis.isMacroFallback
      ? []
      : analysis.affectedTickers
          .filter((t) => !parsedTickers.includes(t.symbol) && !t.isMacroBenchmark)
          .slice(0, Math.max(0, 4 - manualEntities.length));

    affectedTickers = [...manualEntities, ...extraAuto];
    targetSymbol = parsedTickers[0];
  } else if ((params.sector ?? '').trim()) {
    affectedTickers = analysis.affectedTickers.map((t) => ({
      ...t,
      sector: finalSector,
    }));
  }

  const urgency: NewsItem['urgency'] =
    analysis.impactScore >= 80
      ? 'BREAKING'
      : analysis.impactScore >= 65
      ? 'URGENT'
      : 'STANDARD';

  const id = createManualArticleId(cleanHeadline, sanitizedUrl, now.getTime());

  return {
    id,
    guid: id,
    url: sanitizedUrl,
    feedProvider: 'MANUAL_INJECTION',
    headline: cleanHeadline,
    summary: cleanSummary,
    source: cleanSource,
    pubDate: now.toISOString(),
    timestamp:
      now.toLocaleTimeString('en-US', {
        timeZone: 'America/New_York',
        hour12: false,
      }) + ' ET',
    minutesAgo: 0,
    urgency,
    impact: analysis.impact,
    impactScore: analysis.impactScore,
    volatilityScore: analysis.volatilityScore,
    primarySector: finalSector,
    affectedTickers,
    primaryAction: analysis.primaryAction,
    targetSymbol,
    region: 'US',
    sentimentScore: analysis.sentimentScore,
    vixCorrelation: analysis.sentimentScore < 0 ? 0.68 : -0.42,
    liquidityImpact: analysis.impactScore >= 75 ? 'HIGH' : 'MODERATE',
    recommendedHorizon: analysis.volatilityScore >= 80 ? 'Intraday (0-4h)' : '1-2 Days',
    stopLossPct: analysis.stopLossPct,
  };
}
