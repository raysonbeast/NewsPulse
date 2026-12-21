/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MARKET_UNIVERSE, MARKET_UNIVERSE_BY_SYMBOL, UniverseSymbolMeta } from '../data/marketUniverse';
import { mapToYahooSymbol } from './marketSymbols';

export type EntityMatchSource =
  | 'EXCHANGE_QUALIFIED'
  | 'PARENTHETICAL'
  | 'CASHTAG'
  | 'UNIVERSE_NAME'
  | 'MACRO_BENCHMARK';

export interface ResolvedEntity {
  symbol: string;
  yahooSymbol: string;
  name: string;
  sector: string;
  exchange: 'NYSE' | 'NASDAQ' | 'S&P 500' | 'TYO' | 'HKEX' | 'EURONEXT' | 'CRYPTO' | 'FOREX';
  matchSource: EntityMatchSource;
  inHeadline: boolean;
  position: number;
  priorityTier: number;
  isExternal: boolean;
  isMacroBenchmark: boolean;
}

export interface EntityResolutionResult {
  primary: ResolvedEntity;
  secondary: ResolvedEntity[];
  entities: ResolvedEntity[];
  isMacroFallback: boolean;
  primarySector: string;
}

interface TextSpan {
  start: number;
  end: number;
}

interface RawCandidate {
  symbol: string;
  yahooSymbol: string;
  name: string;
  sector?: string;
  exchange: ResolvedEntity['exchange'];
  matchSource: EntityMatchSource;
  inHeadline: boolean;
  position: number;
  priorityTier: number;
  isExternal: boolean;
  isMacroBenchmark: boolean;
  span: TextSpan;
}

const EXCHANGE_SUFFIX_TO_YAHOO: Record<string, string> = {
  LSE: '.L',
  LON: '.L',
  TYO: '.T',
  TSE: '.T',
  HKG: '.HK',
  HKEX: '.HK',
  EPA: '.PA',
  EURONEXT: '.PA',
  AMS: '.AS',
  ETR: '.DE',
  FRA: '.DE',
  TSX: '.TO',
  SWX: '.SW',
  SIX: '.SW',
  BIT: '.MI',
  ASX: '.AX',
  SGX: '.SI',
  NSE: '.NS',
  BSE: '.BO',
  BME: '.MC',
};

const EXCHANGE_LABEL_MAP: Record<string, ResolvedEntity['exchange']> = {
  NASDAQ: 'NASDAQ',
  NASDAQGS: 'NASDAQ',
  NASDAQGM: 'NASDAQ',
  NASDAQCM: 'NASDAQ',
  NYSE: 'NYSE',
  NYSEARCA: 'NYSE',
  NYSEAMERICAN: 'NYSE',
  NYSEMKT: 'NYSE',
  AMEX: 'NYSE',
  BATS: 'NYSE',
  ARCA: 'NYSE',
  TYO: 'TYO',
  TSE: 'TYO',
  HKG: 'HKEX',
  HKEX: 'HKEX',
  EPA: 'EURONEXT',
  EURONEXT: 'EURONEXT',
  AMS: 'EURONEXT',
  ETR: 'EURONEXT',
  FRA: 'EURONEXT',
  LSE: 'EURONEXT',
  LON: 'EURONEXT',
  SWX: 'EURONEXT',
  SIX: 'EURONEXT',
  BIT: 'EURONEXT',
  BME: 'EURONEXT',
  TSX: 'NYSE',
  ASX: 'HKEX',
  SGX: 'HKEX',
  CRYPTO: 'CRYPTO',
  FOREX: 'FOREX',
};

// Common uppercase English/financial/regulatory acronyms that must NOT be misclassified as tickers in parentheses
const PARENTHETICAL_STOPWORDS = new Set([
  'US', 'USA', 'UK', 'EU', 'UN', 'UAE', 'ROC', 'PRC', 'NATO', 'WTO', 'IMF', 'WHO', 'OPEC',
  'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'CNH', 'CAD', 'AUD', 'CHF', 'INR', 'KRW', 'BRL', 'MXN', 'HKD', 'SGD',
  'ET', 'EST', 'EDT', 'CT', 'CST', 'CDT', 'MT', 'MST', 'MDT', 'PT', 'PST', 'PDT', 'GMT', 'UTC', 'BST', 'JST', 'CET',
  'CEO', 'CFO', 'CTO', 'COO', 'CIO', 'CMO', 'EVP', 'SVP', 'VP', 'MD', 'IR', 'PR', 'HR', 'IT',
  'IPO', 'SPO', 'SPAC', 'ETF', 'ETN', 'ADR', 'REIT', 'GDP', 'CPI', 'PCE', 'PPI', 'EPS', 'PE', 'PB', 'PS',
  'ROE', 'ROA', 'ROI', 'ROIC', 'EBITDA', 'EBIT', 'FCF', 'ARR', 'MRR', 'GMV', 'NII', 'NIM', 'BPS', 'TTM',
  'YOY', 'QOQ', 'MOM', 'YTD', 'MTD', 'WTD', 'CAGR', 'NAV', 'AUM',
  'FED', 'FOMC', 'ECB', 'BOJ', 'BOE', 'SNB', 'RBA', 'BOC', 'PBOC', 'RBI',
  'SEC', 'DOJ', 'FTC', 'FDA', 'IRS', 'EPA', 'FCC', 'FAA', 'CFTC', 'OCC', 'FDIC', 'FINRA', 'PCAOB', 'DHS', 'DOD', 'CIA', 'FBI',
  'AI', 'ML', 'LLM', 'GPU', 'CPU', 'TPU', 'API', 'SDK', 'SAAS', 'EV', 'EVS', 'BEV', 'PHEV', 'ICE', 'LNG', 'WTI', 'ESG', 'DEI',
  'NYC', 'DC', 'LA', 'SF', 'CHI', 'HOU', 'ATL', 'BOS', 'SEA', 'MIA', 'LON', 'TYO', 'HKG',
  'Q1', 'Q2', 'Q3', 'Q4', 'FY', 'H1', 'H2', 'CY',
  'UPDATE', 'BREAKING', 'EXCLUSIVE', 'ALERT', 'LIVE', 'VIDEO', 'AUDIO', 'PHOTO', 'OPINION', 'CORRECTED',
  'AP', 'AFP', 'WSJ', 'FT', 'CNBC', 'NYT', 'BBC', 'CNN', 'BLOOMBERG', 'REUTERS',
  'INC', 'LTD', 'PLC', 'LLC', 'LLP', 'CORP', 'CO', 'SA', 'NV', 'AG', 'SE', 'LP', 'CLASS',
  'NEW', 'ALL', 'TOP', 'BIG', 'OLD', 'END', 'RUN', 'ACT', 'LAW', 'TAX', 'PAY', 'FEE', 'NET', 'MAX', 'MIN', 'AVG', 'PCT', 'EST', 'REV',
  'BUY', 'SELL', 'HOLD', 'LONG', 'SHORT', 'CALL', 'PUT', 'BID', 'ASK', 'HIGH', 'LOW', 'OPEN', 'CLOSE',
  'MACRO', 'INDEX', 'CASH', 'DEBT', 'BOND', 'BONDS', 'GOLD', 'OIL', 'GAS', 'COAL',
  'TRUE', 'FALSE', 'NONE', 'NULL', 'TBD', 'TBA', 'FAQ', 'R&D', 'M&A', 'B2B', 'B2C', 'P&L',
  'GOP', 'DNC', 'RNC', 'PAC', 'NATO', 'G7', 'G20', 'BRICS',
  'S&P', 'DOW', 'NYSE', 'NASDAQ', 'AMEX', 'LSE', 'TSX', 'ASX',
  'A', 'I', 'S', 'U', 'Q', 'X',
]);

// Generic dictionary words that must NEVER trigger a bare company-name match without legal suffix (e.g., "price target" != TGT)
const GENERIC_SINGLE_WORD_DENYLIST = new Set([
  'target', 'visa', 'delta', 'block', 'square', 'next', 'match', 'snap', 'zoom',
  'united', 'american', 'general', 'southern', 'northern', 'western', 'eastern',
  'national', 'first', 'fifth', 'global', 'pacific', 'union', 'capital', 'discover',
  'progressive', 'travelers', 'principal', 'mosaic', 'waters', 'ball', 'crown',
  'pool', 'fox', 'news', 'gap', 'best', 'home', 'dollar', 'auto', 'royal', 'shell',
  'key', 'on', 'all', 'now', 'it', 'see', 'new', 'one', 'two', 'sun', 'star', 'sky',
  'iron', 'gold', 'fast', 'core', 'peak', 'edge', 'link', 'flex', 'live', 'real',
  'high', 'low', 'open', 'free', 'true', 'safe', 'fair', 'pure', 'blue', 'red', 'black',
  'white', 'green', 'brown', 'gray', 'silver', 'stone', 'marsh', 'price', 'state',
  'bank', 'fund', 'trust', 'group', 'alpha', 'beta', 'gamma', 'delta', 'omega',
  'sigma', 'nova', 'apex', 'pulse', 'pivot', 'basis', 'scope', 'frame', 'layer',
  'digital', 'health', 'energy', 'power', 'cloud', 'cyber', 'micro', 'macro',
  'equity', 'credit', 'public', 'active', 'direct', 'global', 'oracle', 'modern',
  'region', 'regions', 'domain', 'market', 'markets', 'street', 'center', 'point',
  'mobile', 'motion', 'source', 'bridge', 'harbor', 'summit', 'beacon', 'verge',
  'quest', 'prime', 'first', 'ultra', 'mega', 'meta', 'super', 'hyper', 'inter',
  'cross', 'trans', 'multi', 'omni', 'vertex', 'spiral', 'spark', 'flash', 'shift',
  'clear', 'solid', 'smart', 'rapid', 'light', 'bright', 'bold', 'strong', 'sharp',
  'fresh', 'grand', 'great', 'noble', 'elite', 'prime', 'vital', 'total', 'final',
  'local', 'urban', 'metro', 'world', 'earth', 'solar', 'lunar', 'astro', 'orbit',
  'steel', 'copper', 'nickel', 'lithium', 'cobalt', 'carbon', 'water', 'waste',
  'paper', 'glass', 'grain', 'wheat', 'sugar', 'coffee', 'cotton', 'timber',
  'nasdaq', 'nyse',
]);

// Strictly same-legal-entity DBA / widely recognized brand names (NEVER proxies, sister companies, or competitors!)
const SAME_ENTITY_BRAND_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ['google', 'GOOGL'],
  ['alphabet', 'GOOGL'],
  ['facebook', 'META'],
  ['instagram', 'META'],
  ['whatsapp', 'META'],
  ['meta platforms', 'META'],
  ['aws', 'AMZN'],
  ['amazon', 'AMZN'],
  ['iphone', 'AAPL'],
  ['apple', 'AAPL'],
  ['azure', 'MSFT'],
  ['microsoft', 'MSFT'],
  ['nvidia', 'NVDA'],
  ['broadcom', 'AVGO'],
  ['micron', 'MU'],
  ['advanced micro devices', 'AMD'],
  ['advanced micro', 'AMD'],
  ['intel', 'INTC'],
  ['qualcomm', 'QCOM'],
  ['taiwan semiconductor', 'TSM'],
  ['tsmc', 'TSM'],
  ['asml', 'ASML'],
  ['tesla', 'TSLA'],
  ['ford motor', 'F'],
  ['general motors', 'GM'],
  ['rivian', 'RIVN'],
  ['toyota', '7203'],
  ['sony', '6758'],
  ['goldman sachs', 'GS'],
  ['jpmorgan chase', 'JPM'],
  ['jpmorgan', 'JPM'],
  ['jp morgan', 'JPM'],
  ['bank of america', 'BAC'],
  ['morgan stanley', 'MS'],
  ['citigroup', 'C'],
  ['citi', 'C'],
  ['wells fargo', 'WFC'],
  ['blackrock', 'BLK'],
  ['berkshire hathaway', 'BRK.B'],
  ['berkshire', 'BRK.B'],
  ['mastercard', 'MA'],
  ['visa inc', 'V'],
  ['paypal', 'PYPL'],
  ['coinbase', 'COIN'],
  ['microstrategy', 'MSTR'],
  ['exxonmobil', 'XOM'],
  ['exxon mobil', 'XOM'],
  ['exxon', 'XOM'],
  ['chevron', 'CVX'],
  ['conocophillips', 'COP'],
  ['occidental petroleum', 'OXY'],
  ['lockheed martin', 'LMT'],
  ['lockheed', 'LMT'],
  ['northrop grumman', 'NOC'],
  ['northrop', 'NOC'],
  ['raytheon', 'RTX'],
  ['rtx corp', 'RTX'],
  ['boeing', 'BA'],
  ['ge aerospace', 'GE'],
  ['caterpillar', 'CAT'],
  ['john deere', 'DE'],
  ['deere & co', 'DE'],
  ['home depot', 'HD'],
  ["lowe's", 'LOW'],
  ['walmart', 'WMT'],
  ['costco', 'COST'],
  ['target corp', 'TGT'],
  ['target corporation', 'TGT'],
  ['target stores', 'TGT'],
  ['starbucks', 'SBUX'],
  ['mcdonald\'s', 'MCD'],
  ['coca-cola', 'KO'],
  ['pepsico', 'PEP'],
  ['nike', 'NKE'],
  ['eli lilly', 'LLY'],
  ['unitedhealth', 'UNH'],
  ['johnson & johnson', 'JNJ'],
  ['pfizer', 'PFE'],
  ['merck', 'MRK'],
  ['abbvie', 'ABBV'],
  ['moderna', 'MRNA'],
  ['at&t', 'T'],
  ['verizon', 'VZ'],
  ['t-mobile', 'TMUS'],
  ['comcast', 'CMCSA'],
  ['disney', 'DIS'],
  ['walt disney', 'DIS'],
  ['netflix', 'NFLX'],
  ['salesforce', 'CRM'],
  ['servicenow', 'NOW'],
  ['palantir', 'PLTR'],
  ['crowdstrike', 'CRWD'],
  ['palo alto networks', 'PANW'],
  ['adobe', 'ADBE'],
  ['oracle', 'ORCL'],
  ['alibaba', 'BABA'],
  ['tencent', 'TCEHY'],
  ['bitcoin', 'BTC/USD'],
  ['ethereum', 'ETH'],
  ['oracle corp', 'ORCL'],
  ['oracle corporation', 'ORCL'],
  ['shell plc', 'SHEL'],
  ['delta air lines', 'DAL'],
  ['delta air', 'DAL'],
];

const CORPORATE_SUFFIX_REGEX =
  /(?:\s*(?:,|\.|&)?\s*\b(?:incorporated|inc|corporation|corp|company|companies|co|limited|ltd|plc|llc|llp|lp|n\.v\.|nv|s\.a\.|sa|ag|se|holdings|holding|group|enterprises|enterprise|worldwide|international|trust|partners|capital|global|class\s+[abc]))+\s*\.?$/i;

const LEADING_ARTICLE_REGEX = /^the\s+/i;

const INDUSTRY_TAIL_REGEX =
  /\s+(?:technologies|technology|semiconductors|semiconductor|systems|solutions|communications|financial|sciences|pharmaceuticals|therapeutics|biosciences|petroleum|energy|resources|industries|industrial|aerospace|motors|automotive|retail|wholesale|stores|networks|software|platforms|services|foods|beverage|beverages|brands|health|healthcare|medical|diagnostics|logistics|lines|airlines|airways|railways|properties|realty|electric|power|utility|utilities|insurance|bancorp|bank|banking|financials|management|investment|investments)$/i;

interface NameIndexEntry {
  alias: string;
  aliasLower: string;
  symbol: string;
  meta: UniverseSymbolMeta;
  regex: RegExp;
  requiresTitleCase: boolean;
}

let cachedNameIndex: NameIndexEntry[] | null = null;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildBoundaryRegex(phrase: string, caseSensitive = false): RegExp {
  const escaped = escapeRegex(phrase);
  return new RegExp(`(?:^|[^A-Za-z0-9])${escaped}(?:$|[^A-Za-z0-9])`, caseSensitive ? 'g' : 'gi');
}

function mapUniverseExchange(rawExchange?: string): ResolvedEntity['exchange'] {
  if (!rawExchange) return 'NYSE';
  const upper = rawExchange.toUpperCase();
  if (EXCHANGE_LABEL_MAP[upper]) return EXCHANGE_LABEL_MAP[upper];
  return 'NYSE';
}

function canonicalizeUniverseSymbol(sym: string): string {
  const upper = sym.toUpperCase();
  // Deduplicate dual-class share listings only when matched via company name (Alphabet -> GOOGL)
  if (upper === 'GOOG') return 'GOOGL';
  if (upper === 'FOXA') return 'FOX';
  if (upper === 'NWS') return 'NWSA';
  return upper;
}

function deriveAliasesForMeta(meta: UniverseSymbolMeta): string[] {
  const aliases = new Set<string>();
  const raw = meta.name.replace(/\s*\(Class\s+[A-C]\)\s*/gi, ' ').trim();
  if (raw.length >= 4) {
    aliases.add(raw);
    const noLeadingThe = raw.replace(LEADING_ARTICLE_REGEX, '').trim();
    if (noLeadingThe.length >= 4) aliases.add(noLeadingThe);

    // Strip corporate legal suffixes iteratively
    let stripped = noLeadingThe;
    for (let i = 0; i < 4; i++) {
      const next = stripped.replace(CORPORATE_SUFFIX_REGEX, '').replace(/[.,\s]+$/, '').trim();
      if (!next || next === stripped) break;
      stripped = next;
      if (stripped.length >= 4) aliases.add(stripped);
    }

    // Also try removing trailing `.com` from names like Amazon.com
    const noDotCom = stripped.replace(/\.com$/i, '').trim();
    if (noDotCom.length >= 4 && noDotCom !== stripped) {
      aliases.add(noDotCom);
    }

    // Strip a trailing generic industry word if the remaining stem is distinctive (>= 5 chars, non-generic)
    const noIndustry = noDotCom.replace(INDUSTRY_TAIL_REGEX, '').replace(/[.,\s]+$/, '').trim();
    if (noIndustry.length >= 5 && noIndustry !== noDotCom) {
      const words = noIndustry.split(/\s+/);
      if (words.length >= 2 || !GENERIC_SINGLE_WORD_DENYLIST.has(noIndustry.toLowerCase())) {
        aliases.add(noIndustry);
      }
    }
  }

  return Array.from(aliases).filter((a) => {
    const lower = a.toLowerCase();
    if (lower.length < 4) return false;
    if (!lower.includes(' ') && GENERIC_SINGLE_WORD_DENYLIST.has(lower)) return false;
    return true;
  });
}

function getUniverseNameIndex(): NameIndexEntry[] {
  if (cachedNameIndex) return cachedNameIndex;

  const byAliasAndSymbol = new Map<string, NameIndexEntry>();

  const register = (alias: string, symbol: string, meta: UniverseSymbolMeta, requiresTitleCase = false) => {
    const clean = alias.trim();
    const lower = clean.toLowerCase();
    if (clean.length < 3) return;
    if (!lower.includes(' ') && GENERIC_SINGLE_WORD_DENYLIST.has(lower)) return;
    const key = `${lower}::${symbol}`;
    if (byAliasAndSymbol.has(key)) return;
    byAliasAndSymbol.set(key, {
      alias: clean,
      aliasLower: lower,
      symbol,
      meta,
      regex: buildBoundaryRegex(clean, requiresTitleCase),
      requiresTitleCase,
    });
  };

  // 1. Add verified same-entity brand aliases first
  for (const [brand, sym] of SAME_ENTITY_BRAND_ALIASES) {
    const meta = MARKET_UNIVERSE_BY_SYMBOL[sym];
    if (!meta) continue;
    // Short brands (<= 4 chars like AWS, Citi, RTX, AMD) or ambiguous nouns like Apple/Oracle/Meta require word boundary;
    // title-case sensitive check prevents "meta analysis" or lowercase English words when short.
    const requiresTitleCase = brand === 'apple' || brand === 'oracle' || brand === 'aws' || brand === 'citi';
    const regexPhrase =
      brand === 'aws'
        ? 'AWS'
        : brand === 'apple'
        ? 'Apple'
        : brand === 'oracle'
        ? 'Oracle'
        : brand === 'citi'
        ? 'Citi'
        : brand;
    register(regexPhrase, sym, meta, requiresTitleCase);
  }

  // 2. Add exact/stripped company names from the full 561-ticker master securities dataset
  for (const entry of MARKET_UNIVERSE) {
    const canonicalSym = canonicalizeUniverseSymbol(entry.symbol);
    const canonicalMeta = MARKET_UNIVERSE_BY_SYMBOL[canonicalSym] ?? entry;
    const aliases = deriveAliasesForMeta(entry);
    for (const alias of aliases) {
      // Skip bare lowercase "apple"/"meta"/"adobe"/"oracle" auto-generated forms where sensitivity matters
      const lower = alias.toLowerCase();
      if (lower === 'apple' || lower === 'oracle' || lower === 'citi' || lower === 'meta') {
        const displayForm = lower.charAt(0).toUpperCase() + lower.slice(1);
        register(displayForm, canonicalSym, canonicalMeta, true);
        continue;
      }
      register(alias, canonicalSym, canonicalMeta, false);
    }
  }

  // Sort longest / most specific name match first
  cachedNameIndex = Array.from(byAliasAndSymbol.values()).sort(
    (a, b) => b.aliasLower.length - a.aliasLower.length || a.symbol.localeCompare(b.symbol)
  );
  return cachedNameIndex;
}

/**
 * Sorted disjoint interval set giving O(log k) overlap checks instead of quadratic scans.
 */
class SpanTracker {
  private readonly intervals: TextSpan[] = [];

  private lowerBound(start: number): number {
    let lo = 0;
    let hi = this.intervals.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.intervals[mid].end <= start) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  hasOverlap(span: TextSpan): boolean {
    const idx = this.lowerBound(span.start);
    return idx < this.intervals.length && this.intervals[idx].start < span.end;
  }

  claim(span: TextSpan): void {
    const idx = this.lowerBound(span.start);
    let mergedStart = span.start;
    let mergedEnd = span.end;
    let removeCount = 0;

    while (idx + removeCount < this.intervals.length) {
      const cur = this.intervals[idx + removeCount];
      if (cur.start > mergedEnd) break;
      mergedStart = Math.min(mergedStart, cur.start);
      mergedEnd = Math.max(mergedEnd, cur.end);
      removeCount++;
    }

    this.intervals.splice(idx, removeCount, { start: mergedStart, end: mergedEnd });
  }
}

function isSpanClaimed(claimed: SpanTracker, span: TextSpan): boolean {
  return claimed.hasOverlap(span);
}

function claimSpan(claimed: SpanTracker, span: TextSpan): void {
  claimed.claim(span);
}

/**
 * Extracts an explicit company name immediately preceding an exchange-qualified or parenthetical ticker,
 * e.g. "SpaceX (NasdaqGS:SPCX)" -> "SpaceX" or "Acme Holdings (ACME)" -> "Acme Holdings".
 */
function extractPrecedingCompanyName(text: string, matchStart: number): string | null {
  const prefix = text.slice(Math.max(0, matchStart - 64), matchStart).trimEnd();
  if (!prefix) return null;
  const match = prefix.match(
    /(?:^|[,;:\-–—]|(?:\b(?:of|and|with|for|by|from|into|taps|backs|joins|buys|acquires|sells|names|reports|in|at|on|as|says|sees|warns|cuts|lifts|beats|misses)\s+))([A-Z][A-Za-z0-9&'.\-]*(?:\s+(?:[A-Z][A-Za-z0-9&'.\-]*|&|of|the|and)){0,4})\s*$/
  );
  if (!match || !match[1]) return null;
  const cleaned = match[1].replace(/[.,;:'"]+$/, '').trim();
  if (cleaned.length < 2 || cleaned.length > 48) return null;
  return cleaned;
}

function normalizeExchangeTicker(
  rawExchange: string | undefined,
  rawSymbol: string
): { symbol: string; yahooSymbol: string; exchange: ResolvedEntity['exchange']; isExternal: boolean } {
  const symbol = rawSymbol.trim().toUpperCase();
  const universeMeta = MARKET_UNIVERSE_BY_SYMBOL[symbol];
  if (universeMeta) {
    return {
      symbol: universeMeta.symbol,
      yahooSymbol: mapToYahooSymbol(universeMeta.symbol),
      exchange: mapUniverseExchange(universeMeta.exchange),
      isExternal: false,
    };
  }

  const exUpper = (rawExchange || '').toUpperCase().replace(/[^A-Z]/g, '');
  const exchange = EXCHANGE_LABEL_MAP[exUpper] ?? 'NASDAQ';
  const suffix = EXCHANGE_SUFFIX_TO_YAHOO[exUpper];
  const yahooSymbol = suffix && !symbol.includes('.') ? `${symbol}${suffix}` : mapToYahooSymbol(symbol);

  return {
    symbol,
    yahooSymbol,
    exchange,
    isExternal: true,
  };
}

function extractCandidatesFromZone(rawText: string, inHeadline: boolean): RawCandidate[] {
  const text = rawText.length > 8000 ? rawText.slice(0, 8000) : rawText;
  if (!text || !text.trim()) return [];
  const claimed = new SpanTracker();
  const candidates: RawCandidate[] = [];

  // ── Priority 1: Explicit exchange-qualified tickers (e.g., NasdaqGS:SPCX, NYSE:APO, NASDAQ:NVDA, LSE:BARC)
  const exchangeQualifiedRe =
    /\b(NASDAQ(?:GS|GM|CM)?|NYSE(?:ARCA|AMERICAN|MKT)?|AMEX|BATS|ARCA|LSE|LON|TYO|TSE|HKG|HKEX|EPA|EURONEXT|ETR|FRA|AMS|TSX|SWX|SIX|BIT|ASX|SGX|NSE|BSE|BME)\s*:\s*([A-Z][A-Z0-9.\-]{0,5}|\d{4})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = exchangeQualifiedRe.exec(text)) !== null) {
    const rawEx = m[1];
    const rawSym = m[2].toUpperCase();
    // Require uppercase ticker or 4-digit TYO/HKEX code to avoid matching prose like "NYSE: live updates"
    if (m[2] !== rawSym && !/^\d{4}$/.test(m[2])) continue;
    if (PARENTHETICAL_STOPWORDS.has(rawSym) && !MARKET_UNIVERSE_BY_SYMBOL[rawSym]) continue;

    // Expand claimed span if enclosed in parentheses like "(NasdaqGS:SPCX)"
    let start = m.index;
    let end = m.index + m[0].length;
    if (start > 0 && text[start - 1] === '(' && text[end] === ')') {
      start -= 1;
      end += 1;
    }

    const span: TextSpan = { start, end };
    if (isSpanClaimed(claimed, span)) continue;
    claimSpan(claimed, span);

    const normalized = normalizeExchangeTicker(rawEx, rawSym);
    const universeMeta = MARKET_UNIVERSE_BY_SYMBOL[normalized.symbol];
    const precedingName = extractPrecedingCompanyName(text, start);

    // If an explicit company name immediately precedes the ticker (e.g. "SpaceX (NasdaqGS:SPCX)"), claim it too
    // so downstream passes don't create a duplicate span on the same mention.
    if (precedingName && !universeMeta) {
      const nameIdx = text.lastIndexOf(precedingName, start);
      if (nameIdx >= 0 && start - (nameIdx + precedingName.length) <= 4) {
        claimSpan(claimed, { start: nameIdx, end: nameIdx + precedingName.length });
      }
    }

    candidates.push({
      symbol: normalized.symbol,
      yahooSymbol: normalized.yahooSymbol,
      name: universeMeta?.name ?? precedingName ?? `${normalized.symbol} (External Ticker)`,
      sector: universeMeta?.subSector || universeMeta?.sector,
      exchange: normalized.exchange,
      matchSource: 'EXCHANGE_QUALIFIED',
      inHeadline,
      position: start,
      priorityTier: 0,
      isExternal: normalized.isExternal,
      isMacroBenchmark: false,
      span,
    });
  }

  // ── Priority 2a: Explicit parenthetical tickers (e.g., (SPCX), (GS), (APO), ($NVDA), (BRK.B))
  const parenRe = /\(\s*(\$)?(?:ticker\s*:\s*)?([A-Z]{1,5}(?:\.[A-C])?|\d{4})\s*\)/g;
  while ((m = parenRe.exec(text)) !== null) {
    const hasDollar = Boolean(m[1]);
    const rawSym = m[2].toUpperCase();
    const universeMeta = MARKET_UNIVERSE_BY_SYMBOL[rawSym];

    // Skip single-letter tokens unless explicitly in master universe with non-pronoun/article letter, or prefixed with $
    if (rawSym.length === 1 && !hasDollar && (!universeMeta || PARENTHETICAL_STOPWORDS.has(rawSym))) {
      continue;
    }
    if (!hasDollar && PARENTHETICAL_STOPWORDS.has(rawSym)) {
      continue;
    }

    const span: TextSpan = { start: m.index, end: m.index + m[0].length };
    if (isSpanClaimed(claimed, span)) continue;
    claimSpan(claimed, span);

    const normalized = normalizeExchangeTicker(undefined, rawSym);
    const precedingName = extractPrecedingCompanyName(text, m.index);

    candidates.push({
      symbol: normalized.symbol,
      yahooSymbol: normalized.yahooSymbol,
      name: universeMeta?.name ?? precedingName ?? `${normalized.symbol} (External Ticker)`,
      sector: universeMeta?.subSector || universeMeta?.sector,
      exchange: normalized.exchange,
      matchSource: 'PARENTHETICAL',
      inHeadline,
      position: m.index,
      priorityTier: 1,
      isExternal: normalized.isExternal,
      isMacroBenchmark: false,
      span,
    });
  }

  // ── Priority 2b: Cashtag tickers (e.g., $NVDA, $SPCX, $BRK.B)
  const cashtagRe = /(?:^|[\s([,;])\$([A-Z]{1,5}(?:\.[A-C])?)\b/g;
  while ((m = cashtagRe.exec(text)) !== null) {
    const rawSym = m[1].toUpperCase();
    const universeMeta = MARKET_UNIVERSE_BY_SYMBOL[rawSym];
    if (rawSym.length === 1 && !universeMeta) continue;
    if (PARENTHETICAL_STOPWORDS.has(rawSym) && !universeMeta) continue;

    const dollarIdx = text.indexOf(`$${m[1]}`, m.index);
    const start = dollarIdx >= 0 ? dollarIdx : m.index;
    const span: TextSpan = { start, end: start + m[1].length + 1 };
    if (isSpanClaimed(claimed, span)) continue;
    claimSpan(claimed, span);

    const normalized = normalizeExchangeTicker(undefined, rawSym);
    candidates.push({
      symbol: normalized.symbol,
      yahooSymbol: normalized.yahooSymbol,
      name: universeMeta?.name ?? `${normalized.symbol} (External Ticker)`,
      sector: universeMeta?.subSector || universeMeta?.sector,
      exchange: normalized.exchange,
      matchSource: 'CASHTAG',
      inHeadline,
      position: start,
      priorityTier: 1,
      isExternal: normalized.isExternal,
      isMacroBenchmark: false,
      span,
    });
  }

  // ── Priority 3: Exact company-name matches against the full 561-ticker master securities dataset
  // Longest/most specific name match first with word boundaries so short names never false-match.
  const index = getUniverseNameIndex();
  for (const entry of index) {
    entry.regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = entry.regex.exec(text)) !== null) {
      const matchedText = match[0];
      const offsetInMatch = matchedText.toLowerCase().indexOf(entry.aliasLower);
      const start = match.index + Math.max(0, offsetInMatch);
      const end = start + entry.alias.length;
      const span: TextSpan = { start, end };

      if (isSpanClaimed(claimed, span)) continue;
      claimSpan(claimed, span);

      candidates.push({
        symbol: entry.symbol,
        yahooSymbol: mapToYahooSymbol(entry.symbol),
        name: entry.meta.name,
        sector: entry.meta.subSector || entry.meta.sector,
        exchange: mapUniverseExchange(entry.meta.exchange),
        matchSource: 'UNIVERSE_NAME',
        inHeadline,
        position: start,
        priorityTier: 2,
        isExternal: false,
        isMacroBenchmark: false,
        span,
      });
    }
  }

  return candidates;
}

function selectMacroBenchmark(
  headline: string,
  summary: string
): {
  primary: ResolvedEntity;
  secondary: ResolvedEntity[];
  sector: string;
} {
  const headlineLower = headline.toLowerCase();
  const fullLower = `${headline} ${summary}`.toLowerCase();
  const classify = (lower: string): {
    primary: ResolvedEntity;
    secondary: ResolvedEntity[];
    sector: string;
  } | null => {
  const makeMacro = (
    symbol: string,
    name: string,
    sector: string,
    exchange: ResolvedEntity['exchange'] = 'NYSE'
  ): ResolvedEntity => ({
    symbol,
    yahooSymbol: mapToYahooSymbol(symbol),
    name,
    sector,
    exchange,
    matchSource: 'MACRO_BENCHMARK',
    inHeadline: false,
    position: 0,
    priorityTier: 3,
    isExternal: false,
    isMacroBenchmark: true,
  });

  if (/\b(dollar|dxy|usd|eur\/usd|usd\/jpy|fx|forex|currency|currencies|ecb|BOJ|boj|yuan|yen|euro|pound|sterling)\b/i.test(lower)) {
    const sector = 'Macro - Currency & Central Banks';
    return {
      primary: makeMacro('DXY', 'US Dollar Index', sector),
      secondary: [
        makeMacro('SPY', 'SPDR S&P 500 ETF Trust', sector),
        makeMacro('TLT', 'iShares 20+ Year Treasury Bond ETF', sector),
      ],
      sector,
    };
  }

  if (/\b(treasury|treasuries|bond|bonds|yield|yields|mortgage)\b/.test(lower)) {
    const sector = 'Macro - Monetary Policy';
    return {
      primary: makeMacro('TLT', 'iShares 20+ Year Treasury Bond ETF', sector),
      secondary: [
        makeMacro('SPY', 'SPDR S&P 500 ETF Trust', sector),
        makeMacro('DXY', 'US Dollar Index', sector),
      ],
      sector,
    };
  }

  if (/\b(opec|crude|oil|brent|wti|natural gas|lng|energy|pipeline)\b/.test(lower)) {
    const sector = 'Energy - Crude Oil';
    return {
      primary: makeMacro('CL.1', 'WTI Crude Oil Futures', sector, 'NYSE'),
      secondary: [makeMacro('SPY', 'SPDR S&P 500 ETF Trust', sector)],
      sector,
    };
  }

  if (/\b(gold|silver|precious metal|bullion)\b/.test(lower)) {
    const sector = 'Commodities - Precious Metals';
    return {
      primary: makeMacro('GC.1', 'Gold Futures Spot', sector, 'NYSE'),
      secondary: [
        makeMacro('DXY', 'US Dollar Index', sector),
        makeMacro('SPY', 'SPDR S&P 500 ETF Trust', sector),
      ],
      sector,
    };
  }

  if (/\b(crypto|cryptocurrency|digital asset|stablecoin|blockchain|defi)\b/.test(lower)) {
    const sector = 'Digital Assets & FinTech';
    return {
      primary: makeMacro('BTC/USD', 'Bitcoin (Spot)', sector, 'CRYPTO'),
      secondary: [makeMacro('QQQ', 'Invesco QQQ Trust (NASDAQ 100)', sector, 'NASDAQ')],
      sector,
    };
  }

  if (/\b(semiconductor|semiconductors|chip|chips|chipmaker|chipmakers|ai|artificial intelligence|cloud|tech|software|nasdaq)\b/.test(lower)) {
    const sector = /\b(semiconductor|chip|chipmaker)\b/.test(lower)
      ? 'Technology - Semiconductors'
      : 'Artificial Intelligence & Cloud';
    return {
      primary: makeMacro('QQQ', 'Invesco QQQ Trust (NASDAQ 100)', sector, 'NASDAQ'),
      secondary: [makeMacro('SPY', 'SPDR S&P 500 ETF Trust', sector)],
      sector,
    };
  }

  if (/\b(missile|defense|military|aerospace|war|conflict|blockade|nato|pentagon|black sea|ukraine|russia|taiwan|iran|hormuz|gaza)\b/.test(lower)) {
    const sector = /\b(missile|defense|military|aerospace|pentagon)\b/.test(lower)
      ? 'Aerospace & Defense'
      : 'Global Equities & Macro';
    return {
      primary: makeMacro('SPY', 'SPDR S&P 500 ETF Trust', sector),
      secondary: [
        makeMacro('CL.1', 'WTI Crude Oil Futures', sector),
        makeMacro('GC.1', 'Gold Futures Spot', sector),
      ],
      sector,
    };
  }

  if (/\b(fed|fomc|inflation|cpi|pce|ppi|rate hike|rate cut|interest rate|rates|payroll|jobs report|unemployment|recession|gdp)\b/.test(lower)) {
    const sector = 'Macro - Monetary Policy';
    return {
      primary: makeMacro('SPY', 'SPDR S&P 500 ETF Trust', sector),
      secondary: [
        makeMacro('QQQ', 'Invesco QQQ Trust (NASDAQ 100)', sector, 'NASDAQ'),
        makeMacro('TLT', 'iShares 20+ Year Treasury Bond ETF', sector),
        makeMacro('DXY', 'US Dollar Index', sector),
      ],
      sector,
    };
  }

  return null;
  };

  const fromHeadline = classify(headlineLower);
  if (fromHeadline) return fromHeadline;
  const fromFull = classify(fullLower);
  if (fromFull) return fromFull;

  const sector = 'Global Equities & Macro';
  return {
    primary: {
      symbol: 'SPY',
      yahooSymbol: mapToYahooSymbol('SPY'),
      name: 'SPDR S&P 500 ETF Trust',
      sector,
      exchange: 'NYSE',
      matchSource: 'MACRO_BENCHMARK',
      inHeadline: false,
      position: 0,
      priorityTier: 3,
      isExternal: false,
      isMacroBenchmark: true,
    },
    secondary: [
      {
        symbol: 'QQQ',
        yahooSymbol: mapToYahooSymbol('QQQ'),
        name: 'Invesco QQQ Trust (NASDAQ 100)',
        sector,
        exchange: 'NASDAQ',
        matchSource: 'MACRO_BENCHMARK',
        inHeadline: false,
        position: 0,
        priorityTier: 3,
        isExternal: false,
        isMacroBenchmark: true,
      },
      {
        symbol: 'DIA',
        yahooSymbol: mapToYahooSymbol('DIA'),
        name: 'SPDR Dow Jones Industrial Average ETF',
        sector,
        exchange: 'NYSE',
        matchSource: 'MACRO_BENCHMARK',
        inHeadline: false,
        position: 0,
        priorityTier: 3,
        isExternal: false,
        isMacroBenchmark: true,
      },
    ],
    sector,
  };
}

function inferContextSector(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(semiconductor|chip|foundry|gpu|wafer)\b/.test(lower)) return 'Technology - Semiconductors';
  if (/\b(ai|artificial intelligence|cloud|software|saas|data center)\b/.test(lower)) return 'Artificial Intelligence & Cloud';
  if (/\b(rocket|launch|space|satellite|starlink|defense|missile|aerospace)\b/.test(lower)) return 'Aerospace & Defense';
  if (/\b(oil|crude|gas|lng|opec|energy|pipeline|refinery)\b/.test(lower)) return 'Energy - Integrated & Gas';
  if (/\b(bank|banking|lender|credit|asset manager|private equity|wall street|ipo|underwriter)\b/.test(lower)) return 'Financials - Banking';
  if (/\b(ev|electric vehicle|automaker|auto|vehicle|car)\b/.test(lower)) return 'Consumer Discretionary - Automotive';
  if (/\b(pharma|drug|fda|biotech|hospital|health|clinical)\b/.test(lower)) return 'Healthcare - Pharmaceuticals';
  if (/\b(retail|consumer|grocery|restaurant|apparel|housing|mortgage)\b/.test(lower)) return 'Consumer Discretionary - Retail';
  if (/\b(crypto|bitcoin|ethereum|blockchain|stablecoin)\b/.test(lower)) return 'Digital Assets & FinTech';
  if (/\b(fed|fomc|inflation|cpi|treasury|yield|rate|gdp)\b/.test(lower)) return 'Macro - Monetary Policy';
  return 'Global Equities & Macro';
}

/**
 * Unified, general-purpose entity extraction & resolution pipeline shared by all RSS feeds and manual news.
 *
 * Extraction priority:
 *   1. Explicit exchange-qualified tickers (e.g., NasdaqGS:SPCX, NYSE:APO, LSE:BARC)
 *   2. Explicit parenthetical tickers (e.g., (SPCX), (GS)) & cashtags ($NVDA)
 *   3. Exact company-name matches against the full 561-ticker master securities dataset (longest first)
 *
 * Ranking priority:
 *   - Headline mentions strictly outweigh summary mentions
 *   - Earlier position in the zone outweighs later mentions
 *   - Higher extraction tier breaks ties on equal position
 *
 * Anti-proxy guarantee:
 *   - Never substitutes a competitor, sister company, or sector default ticker when a company is named.
 *   - Falls back to macro/index/commodity benchmarks (SPY, QQQ, DXY, TLT, CL.1, GC.1) only when no company is named.
 */
export function resolveEntitiesForArticle(
  headline: string,
  summary: string = ''
): EntityResolutionResult {
  const headlineCandidates = extractCandidatesFromZone(headline || '', true);
  const summaryCandidates = extractCandidatesFromZone(summary || '', false);
  const allCandidates = [...headlineCandidates, ...summaryCandidates];

  // Deduplicate by symbol, preserving the highest-prominence mention and best metadata (universe name / exchange-qualified)
  const deduped = new Map<string, ResolvedEntity>();

  // Sort candidates by prominence before deduping
  const sorted = allCandidates.sort((a, b) => {
    if (a.inHeadline !== b.inHeadline) return a.inHeadline ? -1 : 1;
    if (a.position !== b.position) return a.position - b.position;
    if (a.priorityTier !== b.priorityTier) return a.priorityTier - b.priorityTier;
    return a.symbol.localeCompare(b.symbol);
  });

  for (const c of sorted) {
    const existing = deduped.get(c.symbol);
    if (!existing) {
      deduped.set(c.symbol, {
        symbol: c.symbol,
        yahooSymbol: c.yahooSymbol,
        name: c.name,
        sector: c.sector || inferContextSector(`${headline} ${summary}`),
        exchange: c.exchange,
        matchSource: c.matchSource,
        inHeadline: c.inHeadline,
        position: c.position,
        priorityTier: c.priorityTier,
        isExternal: c.isExternal,
        isMacroBenchmark: c.isMacroBenchmark,
      });
    } else if (existing.name.endsWith('(External Ticker)') && !c.name.endsWith('(External Ticker)')) {
      // Enrich display name if another mention captured the company name next to the ticker
      existing.name = c.name;
    }
  }

  const uniqueEntities = Array.from(deduped.values()).sort((a, b) => {
    if (a.inHeadline !== b.inHeadline) return a.inHeadline ? -1 : 1;
    if (a.position !== b.position) return a.position - b.position;
    if (a.priorityTier !== b.priorityTier) return a.priorityTier - b.priorityTier;
    return a.symbol.localeCompare(b.symbol);
  });

  if (uniqueEntities.length > 0) {
    const [primary, ...secondary] = uniqueEntities;
    const primarySector =
      primary.sector && primary.sector !== 'Global Equities & Macro'
        ? primary.sector
        : inferContextSector(`${headline} ${summary}`);
    return {
      primary: { ...primary, sector: primarySector },
      secondary,
      entities: [{ ...primary, sector: primarySector }, ...secondary],
      isMacroFallback: false,
      primarySector,
    };
  }

  const macro = selectMacroBenchmark(headline || '', summary || '');
  return {
    primary: macro.primary,
    secondary: macro.secondary,
    entities: [macro.primary, ...macro.secondary],
    isMacroFallback: true,
    primarySector: macro.sector,
  };
}
