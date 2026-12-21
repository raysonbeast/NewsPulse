/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManualNewsItem,
  deriveFallbackHeadlineFromUrl,
  extractArticleMetadataFromHtml,
  isBlockedPrivateHostOrIp,
  parseTickerInputList,
  validatePublicHttpUrl,
} from './manualNews';
import { filterFeedNewsItems, mergeAndDeduplicateNews } from './yahooRss';

test('validatePublicHttpUrl permits http/https public URLs and rejects unsafe schemes or private hosts', () => {
  const valid = validatePublicHttpUrl('https://www.reuters.com/markets/us/fed-rate-update-2026/');
  assert.equal(valid.ok, true);

  assert.equal(validatePublicHttpUrl('javascript:alert(1)').ok, false);
  assert.equal(validatePublicHttpUrl('file:///etc/passwd').ok, false);
  assert.equal(validatePublicHttpUrl('http://localhost:3000/api/health').ok, false);
  assert.equal(validatePublicHttpUrl('http://127.0.0.1/admin').ok, false);
  assert.equal(validatePublicHttpUrl('http://169.254.169.254/latest/meta-data/').ok, false);
  assert.equal(validatePublicHttpUrl('https://10.0.0.1/internal').ok, false);
  assert.equal(validatePublicHttpUrl('https://192.168.1.50/router').ok, false);
  assert.equal(validatePublicHttpUrl('https://evil.example/article').ok, false);
  assert.equal(validatePublicHttpUrl('https://reuters.com.evil.example/article').ok, false);
  assert.equal(validatePublicHttpUrl('http://127.0.0.1:8080/admin').ok, false);
  assert.equal(validatePublicHttpUrl('https://www.reuters.com:8443/markets').ok, false);
  assert.equal(isBlockedPrivateHostOrIp('::1'), true);
  assert.equal(isBlockedPrivateHostOrIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedPrivateHostOrIp('::ffff:7f00:1'), true);
  assert.equal(isBlockedPrivateHostOrIp('0177.0.0.1'), true);
  assert.equal(isBlockedPrivateHostOrIp('2130706433'), true);
  assert.equal(isBlockedPrivateHostOrIp('fe80::1'), true);
  assert.equal(isBlockedPrivateHostOrIp('8.8.8.8'), false);
});

test('extractArticleMetadataFromHtml strips scripts/markup and extracts og/title/description cleanly', () => {
  const html = `
    <html>
      <head>
        <title>Fallback Title | Reuters</title>
        <meta property="og:title" content="Fed Signals Caution on Rate Cuts Amid Sticky Inflation" />
        <meta property="og:description" content="Policymakers emphasized patience before easing borrowing costs." />
        <meta property="og:site_name" content="Reuters" />
        <script>window.secret = "<evil>";</script>
      </head>
      <body>
        <p>Treasury yields rose sharply across two-year and ten-year maturities during New York trading.</p>
      </body>
    </html>
  `;
  const extracted = extractArticleMetadataFromHtml(html, 'https://www.reuters.com/markets/fed');
  assert.equal(extracted.title, 'Fed Signals Caution on Rate Cuts Amid Sticky Inflation');
  assert.ok(extracted.summary.includes('Policymakers emphasized patience'));
  assert.ok(extracted.summary.includes('Treasury yields rose sharply'));
  assert.ok(!extracted.summary.includes('<script>'));
  assert.equal(extracted.siteName, 'Reuters');
});

test('parseTickerInputList normalizes comma/whitespace tickers and drops invalid tokens', () => {
  assert.deepEqual(parseTickerInputList('nvda, $tsla  brk.b, ../bad, spy'), [
    'NVDA',
    'TSLA',
    'BRK.B',
    'SPY',
  ]);
});

test('buildManualNewsItem scores headline, applies explicit tickers/sector/source, and survives mergeAndDeduplicateNews', () => {
  const fixedNow = new Date('2026-11-28T15:00:00Z');
  const item = buildManualNewsItem({
    headline: 'NVIDIA Unveils Next-Gen AI Superchip Amid Massive Hyperscaler Orders',
    summary: 'Hyperscalers expand GPU clusters as semiconductor demand surges.',
    source: 'CUSTOM WIRE',
    sector: 'Technology - Semiconductors',
    tickers: 'NVDA, AVGO, ORCL',
    url: 'https://finance.yahoo.com/news/custom-ai-superchip.html',
    now: fixedNow,
  });

  assert.equal(item.feedProvider, 'MANUAL_INJECTION');
  assert.equal(item.source, 'CUSTOM WIRE');
  assert.equal(item.primarySector, 'Technology - Semiconductors');
  assert.equal(item.targetSymbol, 'NVDA');
  assert.equal(item.affectedTickers[0].symbol, 'NVDA');
  assert.equal(item.affectedTickers[1].symbol, 'AVGO');
  assert.equal(item.affectedTickers[2].symbol, 'ORCL');
  assert.equal(item.minutesAgo, 0);
  assert.ok(item.volatilityScore >= 50);

  const merged = mergeAndDeduplicateNews([item], [], 40);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, item.id);
  assert.equal(filterFeedNewsItems([item]).length, 1);
});

test('deriveFallbackHeadlineFromUrl generates clean fallback title when scraping is blocked', () => {
  const sourceUrl =
    'https://www.bloomberg.com/news/articles/2026-11-28/oil-futures-surge-on-opec-supply-curbs';
  const expectedHost = new URL(sourceUrl).hostname.replace(/^www\./i, '');
  const fallback = deriveFallbackHeadlineFromUrl(sourceUrl);
  assert.equal(expectedHost, 'bloomberg.com');
  assert.ok(fallback.startsWith(`${expectedHost}: `));
  assert.ok(fallback.toLowerCase().includes('oil futures surge'));
});
