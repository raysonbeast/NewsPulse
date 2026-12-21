/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  YAHOO_RSS_URL,
  YAHOO_POLL_INTERVAL_MS,
  VERIFIED_RSS_FEEDS,
  parseRssXml,
  parseYahooRssXml,
  buildFeedNewsItems,
  buildYahooNewsItems,
  mergeAndDeduplicateNews,
  balanceNewsBySector,
  sanitizeExternalNewsUrl,
} from './yahooRss';
import { canonicalSectorBucket } from './sectorGrouping';

test('YAHOO_POLL_INTERVAL_MS is 5 minutes (300_000 ms) and URL points to Yahoo Finance RSS', () => {
  assert.equal(YAHOO_POLL_INTERVAL_MS, 300_000);
  assert.equal(YAHOO_RSS_URL, 'https://finance.yahoo.com/news/rssindex');
  assert.ok(VERIFIED_RSS_FEEDS.some((f) => f.provider === 'CNBC_RSS'));
  assert.ok(VERIFIED_RSS_FEEDS.some((f) => f.provider === 'FT_RSS' && f.paywalled));
  assert.ok(VERIFIED_RSS_FEEDS.some((f) => f.provider === 'WSJ_RSS' && f.paywalled));
});

test('sanitizeExternalNewsUrl allows http/https and blocks javascript/data schemes', () => {
  assert.equal(
    sanitizeExternalNewsUrl('https://finance.yahoo.com/news/nvda-rally-123.html'),
    'https://finance.yahoo.com/news/nvda-rally-123.html'
  );
  assert.equal(sanitizeExternalNewsUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeExternalNewsUrl('data:text/html,<script>alert(1)</script>'), undefined);
});

test('parseYahooRssXml parses CDATA/entities, strips HTML, and deduplicates duplicate stories', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8" ?>
  <rss version="2.0">
    <channel>
      <title>Yahoo Finance</title>
      <item>
        <title><![CDATA[NVIDIA Surges on Record AI Chip Demand &amp; Cloud Orders]]></title>
        <link>https://finance.yahoo.com/news/nvda-ai-surge.html?utm_source=rss</link>
        <guid>nvda-guid-001</guid>
        <pubDate>Sun, 22 Nov 2026 06:10:00 GMT</pubDate>
        <description>&lt;p&gt;Semiconductor demand &lt;b&gt;beats estimates&lt;/b&gt; in Q4.&lt;/p&gt;</description>
        <source>Reuters</source>
      </item>
      <item>
        <title>NVIDIA Surges on Record AI Chip Demand &amp; Cloud Orders</title>
        <link>https://finance.yahoo.com/news/nvda-ai-surge.html</link>
        <guid>nvda-guid-002</guid>
        <pubDate>Sun, 22 Nov 2026 06:12:00 GMT</pubDate>
        <description>Syndicated duplicate headline should be removed.</description>
      </item>
      <item>
        <title>Fed Warns Sticky Services Inflation Could Delay Rate Cuts</title>
        <link>https://finance.yahoo.com/news/fed-inflation-warning.html</link>
        <guid>fed-guid-003</guid>
        <pubDate>Sun, 22 Nov 2026 05:30:00 GMT</pubDate>
        <description>Treasury yields rose after central bank remarks.</description>
      </item>
      <item>
        <title>Unsafe Link Test Story</title>
        <link>javascript:alert(1)</link>
        <guid>unsafe-guid-004</guid>
        <pubDate>Sun, 22 Nov 2026 05:00:00 GMT</pubDate>
        <description>Should preserve text without unsafe url.</description>
      </item>
    </channel>
  </rss>`;

  const entries = parseYahooRssXml(sampleXml);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].title, 'NVIDIA Surges on Record AI Chip Demand & Cloud Orders');
  assert.equal(entries[0].summary, 'Semiconductor demand beats estimates in Q4.');
  assert.equal(entries[0].sourceName, 'Reuters · Yahoo Finance');
  assert.equal(entries[1].guid, 'fed-guid-003');
  assert.equal(entries[2].link, undefined);
});

test('parseRssXml preserves verified CNBC/FT/WSJ metadata and paywall flags cleanly', () => {
  const wsjXml = `<rss><channel>
    <item>
      <guid>WP-WSJ-101</guid>
      <title>Banks&#x2019; Bond Trading Revenue Jumps as Rates Swing</title>
      <description>JPMorgan and Goldman Sachs report stronger fixed-income desks.</description>
      <link>https://www.wsj.com/finance/banks-bond-trading-101?mod=rss_markets_main</link>
      <pubDate>Sun, 22 Nov 2026 07:00:00 GMT</pubDate>
    </item>
  </channel></rss>`;

  const parsedWsj = parseRssXml(wsjXml, {
    provider: 'WSJ_RSS',
    sourceLabel: 'Wall Street Journal Markets',
    category: 'Markets',
    paywalled: true,
  });
  const builtWsj = buildFeedNewsItems(parsedWsj, new Date('2026-11-22T07:10:00Z'), 'WSJ_RSS');
  assert.equal(builtWsj.length, 1);
  assert.equal(builtWsj[0].feedProvider, 'WSJ_RSS');
  assert.equal(builtWsj[0].isPaywalled, true);
  assert.ok(builtWsj[0].id.startsWith('wsj-rss-'));
  assert.equal(builtWsj[0].headline, 'Banks’ Bond Trading Revenue Jumps as Rates Swing');

  const cnbcXml = `<rss><channel>
    <item>
      <guid>cnbc-202</guid>
      <title>Eli Lilly Drug Approval Boosts Healthcare Stocks</title>
      <description>FDA clearance lifts pharma outlook for 2027.</description>
      <link>https://www.cnbc.com/2026/11/22/eli-lilly-fda.html</link>
      <pubDate>Sun, 22 Nov 2026 07:05:00 GMT</pubDate>
    </item>
  </channel></rss>`;
  const builtCnbc = buildFeedNewsItems(
    parseRssXml(cnbcXml, { provider: 'CNBC_RSS', sourceLabel: 'CNBC Top News', category: 'Top News', paywalled: false }),
    new Date('2026-11-22T07:10:00Z'),
    'CNBC_RSS'
  );
  assert.equal(builtCnbc[0].feedProvider, 'CNBC_RSS');
  assert.equal(builtCnbc[0].isPaywalled, false);
  assert.ok(builtCnbc[0].id.startsWith('cnbc-rss-'));
});

test('buildYahooNewsItems produces quantified NewsItems and mergeAndDeduplicateNews prevents repeats across polls', () => {
  const entries = parseYahooRssXml(`
    <rss><channel>
      <item>
        <title>OPEC+ Announces Surprise Crude Output Cut Triggering Oil Rally</title>
        <link>https://finance.yahoo.com/news/opec-oil-cut.html</link>
        <guid>opec-001</guid>
        <pubDate>Sun, 22 Nov 2026 06:00:00 GMT</pubDate>
        <description>WTI crude jumped 4% after OPEC output curbs.</description>
      </item>
    </channel></rss>
  `);

  const now = new Date('2026-11-22T06:15:00Z');
  const firstPoll = buildYahooNewsItems(entries, now);
  assert.equal(firstPoll.length, 1);
  assert.equal(firstPoll[0].minutesAgo, 15);
  assert.ok(firstPoll[0].volatilityScore > 50);

  const secondEntries = parseYahooRssXml(`
    <rss><channel>
      <item>
        <title>OPEC+ Announces Surprise Crude Output Cut Triggering Oil Rally</title>
        <link>https://finance.yahoo.com/news/opec-oil-cut.html?utm_medium=feed</link>
        <guid>opec-001</guid>
        <pubDate>Sun, 22 Nov 2026 06:00:00 GMT</pubDate>
        <description>WTI crude jumped 4% after OPEC output curbs.</description>
      </item>
      <item>
        <title>Semiconductor Equipment Tariffs Weigh on Chipmakers</title>
        <link>https://finance.yahoo.com/news/chip-tariffs.html</link>
        <guid>chip-002</guid>
        <pubDate>Sun, 22 Nov 2026 06:14:00 GMT</pubDate>
        <description>Export restrictions hit equipment suppliers.</description>
      </item>
    </channel></rss>
  `);
  const secondPoll = buildYahooNewsItems(secondEntries, now);

  const merged = mergeAndDeduplicateNews(firstPoll, secondPoll);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].guid, 'opec-001');
  assert.equal(merged[0].url, 'https://finance.yahoo.com/news/opec-oil-cut.html?utm_medium=feed');
  assert.equal(merged[1].guid, 'chip-002');
  assert.equal(merged[1].url, 'https://finance.yahoo.com/news/chip-tariffs.html');

  // Non-verified synthetic/template items (Defense, Maritime, Bloomberg Wire, etc.) must be filtered out
  const syntheticDefenseItem = {
    ...firstPoll[0],
    id: 'wire-12345',
    guid: undefined,
    feedProvider: undefined,
    source: 'Defense News Washington',
    headline: 'Pentagon Awards $9.4B Hypersonic Interceptor Missile Contract',
    url: 'javascript:alert(1)',
  };
  const syntheticMaritimeItem = {
    ...firstPoll[0],
    id: 'news-1',
    guid: undefined,
    feedProvider: undefined,
    source: 'Lloyds Maritime Intelligence',
    headline: 'Bab-el-Mandeb Strait Drone Interception',
  };

  const filteredMerged = mergeAndDeduplicateNews(
    [syntheticDefenseItem, ...firstPoll],
    [syntheticMaritimeItem, ...secondPoll]
  );
  assert.equal(filteredMerged.length, 2);
  assert.ok(filteredMerged.every((item) => item.feedProvider === 'YAHOO_FINANCE_RSS'));
});

test('balanceNewsBySector caps any single sector to max 2 stories in the top 10', () => {
  const base = buildYahooNewsItems(
    parseYahooRssXml(`<rss><channel>
      <item><title>Seed Item</title><guid>seed</guid><pubDate>Sun, 22 Nov 2026 06:00:00 GMT</pubDate></item>
    </channel></rss>`)
  )[0];

  const makeItem = (id: string, sector: string, targetSymbol: string, vol: number) => ({
    ...base,
    id,
    guid: id,
    headline: `${id} headline`,
    primarySector: sector,
    targetSymbol,
    volatilityScore: vol,
    impactScore: vol,
  });

  const pool = [
    makeItem('t1', 'Technology - Semiconductors', 'NVDA', 98),
    makeItem('t2', 'Technology - Semiconductors', 'AMD', 97),
    makeItem('t3', 'Technology - Semiconductors', 'INTC', 96),
    makeItem('t4', 'Artificial Intelligence & Cloud', 'MSFT', 95),
    makeItem('t5', 'Technology - Consumer & Cloud', 'AAPL', 94),
    makeItem('e1', 'Energy - Crude Oil', 'XOM', 88),
    makeItem('e2', 'Energy - Crude Oil', 'CVX', 84),
    makeItem('f1', 'Financials - Banking', 'JPM', 82),
    makeItem('h1', 'Healthcare - Pharmaceuticals', 'LLY', 80),
    makeItem('d1', 'Aerospace & Defense', 'LMT', 78),
    makeItem('c1', 'Consumer Discretionary - Retail', 'WMT', 75),
    makeItem('a1', 'Electric Vehicles & Clean Tech', 'TSLA', 73),
    makeItem('m1', 'Macro - Monetary Policy', 'SPY', 71),
  ];

  const balanced = balanceNewsBySector(pool, { topN: 10, maxPerSectorInTop: 2 });
  assert.equal(balanced.length, pool.length);

  const top10 = balanced.slice(0, 10);
  const bucketCounts: Record<string, number> = {};
  for (const item of top10) {
    const bucket = canonicalSectorBucket(item.primarySector, item.targetSymbol);
    bucketCounts[bucket] = (bucketCounts[bucket] ?? 0) + 1;
  }

  for (const [bucket, count] of Object.entries(bucketCounts)) {
    assert.ok(count <= 2, `Expected bucket ${bucket} <= 2 in top 10, got ${count}`);
  }
  assert.equal(bucketCounts.TECH_SEMI, 2);
  assert.ok(top10.some((i) => i.id === 't1'));
  assert.ok(top10.some((i) => i.id === 't2'));
  assert.ok(top10.some((i) => i.id === 'h1'));
  assert.ok(top10.some((i) => i.id === 'e1'));
});


