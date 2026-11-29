/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  YAHOO_RSS_URL,
  YAHOO_POLL_INTERVAL_MS,
  parseYahooRssXml,
  buildYahooNewsItems,
  mergeAndDeduplicateNews,
  sanitizeExternalNewsUrl,
} from './yahooRss';

test('YAHOO_POLL_INTERVAL_MS is 5 minutes (300_000 ms) and URL points to Yahoo Finance RSS', () => {
  assert.equal(YAHOO_POLL_INTERVAL_MS, 300_000);
  assert.equal(YAHOO_RSS_URL, 'https://finance.yahoo.com/news/rssindex');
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

  // Second poll with identical story (different tracking param) plus one new story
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

  // Non-Yahoo synthetic/template items (Defense, Maritime, Bloomberg Wire, etc.) must be filtered out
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

