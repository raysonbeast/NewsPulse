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

export const ALLOWED_NEWS_HOST_SUFFIXES: readonly string[] = [
  'yahoo.com',
  'cnbc.com',
  'cnbc.co.uk',
  'ft.com',
  'wsj.com',
  'dowjones.io',
  'reuters.com',
  'bloomberg.com',
  'marketwatch.com',
  'barrons.com',
  'seekingalpha.com',
  'benzinga.com',
  'nytimes.com',
  'economist.com',
  'apnews.com',
  'bbc.com',
  'bbc.co.uk',
  'theguardian.com',
  'businessinsider.com',
  'forbes.com',
  'investopedia.com',
  'fool.com',
  'nasdaq.com',
  'nyse.com',
  'sec.gov',
  'federalreserve.gov',
  'finnhub.io',
];

function normalizeHostname(rawHost: string): string {
  let host = rawHost.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  while (host.endsWith('.')) {
    host = host.slice(0, -1);
  }
  return host;
}

/**
 * Checks whether a hostname strictly matches an allowlisted trusted financial/news domain.
 */
export function isAllowedFinancialHost(rawHost: string): boolean {
  const host = normalizeHostname(rawHost);
  if (!host || host.includes('..') || host.includes('%')) return false;
  return ALLOWED_NEWS_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

function isBlockedIpv4Octets(a: number, b: number): boolean {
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

function parseMappedIpv4Hex(tail: string): [number, number] | null {
  const hexParts = tail.split(':');
  if (hexParts.length !== 2) return null;
  if (!/^[0-9a-f]{1,4}$/i.test(hexParts[0]) || !/^[0-9a-f]{1,4}$/i.test(hexParts[1])) {
    return null;
  }
  const hi = Number.parseInt(hexParts[0], 16);
  return [(hi >> 8) & 0xff, hi & 0xff];
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    // Reject leading zeros (octal ambiguity) and non-digit parts
    if (!part || part.length > 3 || !/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    octets.push(n);
  }
  return octets;
}

/**
 * Blocks loopback, private, link-local, metadata, alternate-encoding IPs, and internal hostnames.
 */
export function isBlockedPrivateHostOrIp(rawHost: string): boolean {
  const host = normalizeHostname(rawHost);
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

  // Block single-integer / hex / octal shorthand IPv4 encodings (e.g., 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^\d+$/.test(zoneClean) || /^0x[0-9a-f]+$/i.test(zoneClean)) {
    return true;
  }

  // IPv4 literal check
  const ipv4 = parseIpv4Octets(zoneClean);
  if (ipv4) {
    return isBlockedIpv4Octets(ipv4[0], ipv4[1]);
  }
  if (/^[\d.]+$/.test(zoneClean)) {
    return true;
  }

  // IPv6 literal checks (non-recursive)
  if (zoneClean.includes(':')) {
    if (zoneClean === '::' || zoneClean === '::1') return true;
    if (zoneClean.startsWith('::ffff:')) {
      const mapped = zoneClean.slice('::ffff:'.length);
      const dotted = parseIpv4Octets(mapped);
      if (dotted) {
        return isBlockedIpv4Octets(dotted[0], dotted[1]);
      }
      const hexPair = parseMappedIpv4Hex(mapped);
      if (hexPair) {
        return isBlockedIpv4Octets(hexPair[0], hexPair[1]);
      }
      return true;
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
 * Validates that a user-supplied URL uses http: or https:, uses a standard port,
 * does not target local/private infrastructure, and matches the trusted financial/news domain allowlist.
 */
export function validatePublicHttpUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
  const cleaned = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!cleaned || cleaned.length > 2048) {
    return { ok: false, error: 'A valid article URL (max 2048 chars) is required.' };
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

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, error: 'Only standard HTTP/HTTPS ports (80, 443) are allowed.' };
  }

  if (isBlockedPrivateHostOrIp(parsed.hostname)) {
    return { ok: false, error: 'Private, loopback, or internal network URLs cannot be fetched.' };
  }

  if (!isAllowedFinancialHost(parsed.hostname)) {
    return {
      ok: false,
      error: 'URL domain is not in the trusted financial news allowlist.',
    };
  }

  return { ok: true, url: parsed };
}

const SKIP_HTML_ELEMENTS = new Set(['script', 'style', 'noscript', 'svg', 'iframe', 'textarea', 'option']);

/**
 * Strictly O(n) single-pass removal of non-text HTML container elements without regexes.
 */
function stripNonTextElementsLinear(html: string): string {
  const lower = html.toLowerCase();
  const out: string[] = [];
  let i = 0;
  const len = html.length;

  while (i < len) {
    const openIdx = lower.indexOf('<', i);
    if (openIdx === -1) {
      out.push(html.slice(i));
      break;
    }
    if (openIdx > i) {
      out.push(html.slice(i, openIdx));
    }
    const nextIdx = openIdx + 1;
    let tagEnd = nextIdx;
    while (tagEnd < len) {
      const ch = lower.charCodeAt(tagEnd);
      const isAlphaNum = (ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57);
      if (!isAlphaNum) break;
      tagEnd++;
    }
    const tagName = lower.slice(nextIdx, tagEnd);
    const gtIdx = lower.indexOf('>', tagEnd);
    if (gtIdx === -1) {
      break;
    }
    if (SKIP_HTML_ELEMENTS.has(tagName) && lower[gtIdx - 1] !== '/') {
      const closeMarker = `</${tagName}`;
      const closeIdx = lower.indexOf(closeMarker, gtIdx + 1);
      if (closeIdx === -1) {
        break;
      }
      const closeGt = lower.indexOf('>', closeIdx + closeMarker.length);
      i = closeGt === -1 ? len : closeGt + 1;
      out.push(' ');
      continue;
    }
    out.push(html.slice(openIdx, gtIdx + 1));
    i = gtIdx + 1;
  }

  return out.join('');
}

/**
 * Linear O(n) HTML attribute parser for individual <meta ...> tags.
 */
function readTagAttributes(tagInner: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const len = tagInner.length;
  let i = 0;

  while (i < len) {
    while (i < len && tagInner.charCodeAt(i) <= 32) i++;
    if (i >= len || tagInner[i] === '/') break;
    const nameStart = i;
    while (i < len) {
      const ch = tagInner.charCodeAt(i);
      if (ch <= 32 || ch === 61 || ch === 47 || ch === 62) break;
      i++;
    }
    const name = tagInner.slice(nameStart, i).toLowerCase();
    while (i < len && tagInner.charCodeAt(i) <= 32) i++;
    if (tagInner[i] !== '=') {
      if (name) attrs.set(name, '');
      continue;
    }
    i++; // skip '='
    while (i < len && tagInner.charCodeAt(i) <= 32) i++;
    let value = '';
    if (tagInner[i] === '"' || tagInner[i] === "'") {
      const quote = tagInner[i++];
      const endQuote = tagInner.indexOf(quote, i);
      if (endQuote === -1) {
        value = tagInner.slice(i);
        i = len;
      } else {
        value = tagInner.slice(i, endQuote);
        i = endQuote + 1;
      }
    } else {
      const valStart = i;
      while (i < len && tagInner.charCodeAt(i) > 32 && tagInner[i] !== '>') i++;
      value = tagInner.slice(valStart, i);
    }
    if (name && !attrs.has(name)) {
      attrs.set(name, value);
    }
  }

  return attrs;
}

/**
 * Linear O(n) single-pass scanner extracting <meta> tags, <title>, and first few <p> blocks.
 */
function scanHtmlMetadataLinear(html: string): {
  metaMap: Map<string, string>;
  titleText: string;
  paragraphs: string[];
} {
  const metaMap = new Map<string, string>();
  let titleText = '';
  const paragraphs: string[] = [];

  const lower = html.toLowerCase();
  const len = html.length;
  let i = 0;

  while (i < len) {
    const openIdx = lower.indexOf('<', i);
    if (openIdx === -1) break;
    const gtIdx = lower.indexOf('>', openIdx + 1);
    if (gtIdx === -1) break;

    const tagContent = html.slice(openIdx + 1, gtIdx);
    const tagLower = lower.slice(openIdx + 1, gtIdx);

    if (tagLower.startsWith('meta') && (tagLower.length === 4 || tagLower.charCodeAt(4) <= 32)) {
      const attrs = readTagAttributes(tagContent.slice(4));
      const prop = attrs.get('property')?.toLowerCase();
      const name = attrs.get('name')?.toLowerCase();
      const content = attrs.get('content');
      if (content !== undefined) {
        const clean = stripHtmlToPlainText(content);
        if (clean) {
          if (prop && !metaMap.has(`property:${prop}`)) metaMap.set(`property:${prop}`, clean);
          if (name && !metaMap.has(`name:${name}`)) metaMap.set(`name:${name}`, clean);
        }
      }
      i = gtIdx + 1;
      continue;
    }

    if (
      !titleText &&
      tagLower.startsWith('title') &&
      (tagLower.length === 5 || tagLower.charCodeAt(5) <= 32)
    ) {
      const closeIdx = lower.indexOf('</title', gtIdx + 1);
      if (closeIdx !== -1) {
        titleText = stripHtmlToPlainText(html.slice(gtIdx + 1, closeIdx));
        const closeGt = lower.indexOf('>', closeIdx);
        i = closeGt === -1 ? len : closeGt + 1;
        continue;
      }
    }

    if (
      paragraphs.length < 6 &&
      tagLower.startsWith('p') &&
      (tagLower.length === 1 || tagLower.charCodeAt(1) <= 32)
    ) {
      const closeIdx = lower.indexOf('</p', gtIdx + 1);
      if (closeIdx !== -1) {
        const pText = stripHtmlToPlainText(html.slice(gtIdx + 1, closeIdx));
        if (pText.length >= 45 && !/^cookie|subscribe|sign in|all rights reserved/i.test(pText)) {
          paragraphs.push(pText);
        }
        const closeGt = lower.indexOf('>', closeIdx);
        i = closeGt === -1 ? len : closeGt + 1;
        continue;
      }
    }

    i = gtIdx + 1;
  }

  return { metaMap, titleText, paragraphs: paragraphs.slice(0, 3) };
}

/**
 * Safely extracts plain-text headline, summary, and site name from raw HTML using linear parsing (no regex HTML filters).
 */
export function extractArticleMetadataFromHtml(
  rawHtml: string,
  sourceUrl: string
): { title: string; summary: string; siteName: string } {
  if (!rawHtml || typeof rawHtml !== 'string') {
    return { title: '', summary: '', siteName: '' };
  }

  const boundedHtml = rawHtml.length > 512 * 1024 ? rawHtml.slice(0, 512 * 1024) : rawHtml;
  const cleanedHtml = stripNonTextElementsLinear(boundedHtml);
  const { metaMap, titleText, paragraphs } = scanHtmlMetadataLinear(cleanedHtml);

  const ogTitle = metaMap.get('property:og:title') ?? '';
  const twitterTitle = metaMap.get('name:twitter:title') ?? '';
  const title = (ogTitle || twitterTitle || titleText).slice(0, 260).trim();

  const ogDesc = metaMap.get('property:og:description') ?? '';
  const metaDesc = metaMap.get('name:description') ?? '';
  const twitterDesc = metaMap.get('name:twitter:description') ?? '';

  const paragraphExcerpt = paragraphs.join(' ').trim();
  const baseDesc = (ogDesc || twitterDesc || metaDesc).trim();
  const summary = (
    baseDesc && paragraphExcerpt && !paragraphExcerpt.includes(baseDesc)
      ? `${baseDesc} ${paragraphExcerpt}`
      : baseDesc || paragraphExcerpt
  )
    .slice(0, 900)
    .trim();

  const siteNameMeta = metaMap.get('property:og:site_name') ?? '';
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
