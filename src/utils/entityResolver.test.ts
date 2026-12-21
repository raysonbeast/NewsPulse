/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEntitiesForArticle } from './entityResolver.ts';
import { analyzeMarketHeadline } from './volatilityEngine.ts';
import { buildFeedNewsItems } from './yahooRss.ts';

test('extracts explicit exchange-qualified tickers and preserves external symbols with Yahoo suffix mapping', () => {
  const spcx = resolveEntitiesForArticle(
    'SpaceX (NasdaqGS:SPCX) Raises Guidance After Record Launch Cadence',
    'The company expanded orbital deployment capacity without mentioning other automakers.'
  );
  assert.equal(spcx.isMacroFallback, false);
  assert.equal(spcx.primary.symbol, 'SPCX');
  assert.equal(spcx.primary.matchSource, 'EXCHANGE_QUALIFIED');
  assert.equal(spcx.primary.isExternal, true);
  assert.equal(spcx.primary.name, 'SpaceX');

  const uk = resolveEntitiesForArticle(
    'Barclays (LSE:BARC) outlines higher shareholder payouts alongside NYSE:APO credit partnership'
  );
  assert.equal(uk.isMacroFallback, false);
  assert.equal(uk.primary.symbol, 'BARC');
  assert.equal(uk.primary.yahooSymbol, 'BARC.L');
  assert.equal(uk.primary.isExternal, true);
  assert.equal(uk.secondary[0]?.symbol, 'APO');
  assert.equal(uk.secondary[0]?.matchSource, 'EXCHANGE_QUALIFIED');
  assert.equal(uk.secondary[0]?.isExternal, true);

  const nvda = resolveEntitiesForArticle('NASDAQ:NVDA beats data center revenue expectations');
  assert.equal(nvda.isMacroFallback, false);
  assert.equal(nvda.primary.symbol, 'NVDA');
  assert.equal(nvda.primary.isExternal, false);
  assert.equal(nvda.primary.matchSource, 'EXCHANGE_QUALIFIED');
});

test('extracts parenthetical tickers and multiple secondary companies in prominence order', () => {
  const withExplicitSecondary = resolveEntitiesForArticle(
    'SpaceX (SPCX) taps Apollo (APO), Goldman Sachs, and Nvidia for orbital compute financing',
    'The syndicate expects multi-year GPU infrastructure commitments.'
  );
  assert.equal(withExplicitSecondary.isMacroFallback, false);
  assert.equal(withExplicitSecondary.primary.symbol, 'SPCX');
  assert.equal(withExplicitSecondary.primary.matchSource, 'PARENTHETICAL');
  assert.equal(withExplicitSecondary.primary.isExternal, true);
  assert.deepEqual(
    withExplicitSecondary.secondary.map((e) => e.symbol),
    ['APO', 'GS', 'NVDA']
  );

  // When Apollo appears without a ticker and is not in the 561-ticker master list,
  // the resolver must NOT fabricate or substitute an unrelated ticker for Apollo.
  const withoutApolloTicker = resolveEntitiesForArticle(
    'SpaceX (SPCX) taps Apollo, Goldman Sachs, and Nvidia on financing round'
  );
  assert.equal(withoutApolloTicker.primary.symbol, 'SPCX');
  assert.deepEqual(
    withoutApolloTicker.secondary.map((e) => e.symbol),
    ['GS', 'NVDA']
  );
  assert.ok(!withoutApolloTicker.entities.some((e) => e.symbol === 'TSLA'));
});

test('strict anti-proxy rule: SpaceX headlines never map to TSLA or unrelated EV/chip peers', () => {
  const analysis = analyzeMarketHeadline(
    'SpaceX Starlink Reaches New Subscriber Milestone Amid Global Broadband Expansion',
    'Satellite launch volume accelerated across North America and Europe.'
  );
  // No ticker is explicitly named and SpaceX is not in the 561-ticker dataset,
  // so it must fall back to a macro benchmark instead of substituting TSLA/RIVN/GM/NVDA.
  assert.equal(analysis.isMacroFallback, true);
  assert.ok(!analysis.affectedTickers.some((t) => ['TSLA', 'RIVN', 'GM', 'NVDA'].includes(t.symbol)));

  const withTicker = analyzeMarketHeadline(
    'SpaceX (NasdaqGS:SPCX) posts margin expansion as Starlink grows enterprise adoption'
  );
  assert.equal(withTicker.isMacroFallback, false);
  assert.equal(withTicker.targetSymbol, 'SPCX');
  assert.equal(withTicker.affectedTickers[0].symbol, 'SPCX');
  assert.ok(withTicker.affectedTickers[0].isExternal);
  assert.ok(!withTicker.affectedTickers.some((t) => t.symbol === 'TSLA'));
  assert.ok(withTicker.rationale.includes('SPCX'));
  assert.ok(!withTicker.rationale.includes('TSLA'));
});

test('pure macro and policy headlines fall back to macro/index benchmarks rather than single stocks', () => {
  const fed = resolveEntitiesForArticle(
    'Federal Reserve signals patience on interest rate cuts as CPI inflation stays firm'
  );
  assert.equal(fed.isMacroFallback, true);
  assert.equal(fed.primary.symbol, 'SPY');
  assert.equal(fed.primary.isMacroBenchmark, true);

  const fx = resolveEntitiesForArticle(
    'US dollar strengthens against the yen after BOJ leaves monetary policy unchanged'
  );
  assert.equal(fx.isMacroFallback, true);
  assert.equal(fx.primary.symbol, 'DXY');
  assert.equal(fx.primary.yahooSymbol, 'DX-Y.NYB');

  const bonds = resolveEntitiesForArticle(
    'Treasury yields jump to multi-month highs ahead of 10-year bond auction'
  );
  assert.equal(bonds.isMacroFallback, true);
  assert.equal(bonds.primary.symbol, 'TLT');

  const oil = resolveEntitiesForArticle(
    'OPEC agrees to extend crude oil output curbs through next quarter'
  );
  assert.equal(oil.isMacroFallback, true);
  assert.equal(oil.primary.symbol, 'CL.1');

  const gold = resolveEntitiesForArticle(
    'Gold climbs to record high as central banks increase bullion reserves'
  );
  assert.equal(gold.isMacroFallback, true);
  assert.equal(gold.primary.symbol, 'GC.1');

  const chips = resolveEntitiesForArticle(
    'New semiconductor export curbs weigh on global chip demand outlook'
  );
  assert.equal(chips.isMacroFallback, true);
  assert.equal(chips.primary.symbol, 'QQQ');
});

test('ignores uppercase stopwords, ambiguous dictionary nouns, and prioritizes headline over summary', () => {
  const stopwords = resolveEntitiesForArticle(
    'New (US) and (EU) rules on (AI) safety reviewed by (CEO) and (SEC) officials (BLOOMBERG)'
  );
  assert.equal(stopwords.isMacroFallback, true);

  const targetNoun = resolveEntitiesForArticle(
    'Analysts raise price target on broader equities after steady session'
  );
  assert.equal(targetNoun.isMacroFallback, true);
  assert.ok(!targetNoun.entities.some((e) => e.symbol === 'TGT'));

  const prominence = resolveEntitiesForArticle(
    'Microsoft expands enterprise cloud security suite',
    'Nvidia and Amazon Web Services also participated in the industry keynote.'
  );
  assert.equal(prominence.isMacroFallback, false);
  assert.equal(prominence.primary.symbol, 'MSFT');
  assert.equal(prominence.primary.inHeadline, true);
  assert.deepEqual(
    prominence.secondary.map((e) => e.symbol),
    ['NVDA', 'AMZN']
  );

  // Feed pipeline propagates isMacroFallback and synchronized targetSymbol end-to-end
  const [macroItem] = buildFeedNewsItems(
    [
      {
        title: 'Treasury yields edge lower ahead of Federal Reserve policy minutes',
        summary: 'Bond traders reassess rate path across maturities.',
        link: 'https://www.cnbc.com/2026/12/20/treasury-yields.html',
        pubDate: new Date().toISOString(),
        guid: 'guid-macro-1',
        sourceName: 'CNBC Markets',
        feedProvider: 'CNBC_RSS',
        feedCategory: 'Markets',
        isPaywalled: false,
      },
    ],
    new Date(),
    'CNBC_RSS'
  );
  assert.equal(macroItem.targetSymbol, 'TLT');
  assert.equal(macroItem.isMacroFallback, true);
  assert.equal(macroItem.affectedTickers[0].symbol, 'TLT');

  const nasdaqIndex = resolveEntitiesForArticle(
    'Anthropic’s Nasdaq-100 Entry, New AI Export Legislation In Focus',
    'Anthropic is set to join the Nasdaq-100 on Monday.'
  );
  assert.equal(nasdaqIndex.isMacroFallback, true);
  assert.equal(nasdaqIndex.primary.symbol, 'QQQ');

  const fedHeadline = resolveEntitiesForArticle(
    "Chicago Fed's Goolsbee warns AI is posing 'dangerous' inflation threat",
    'Price increases from energy and tariffs are beginning to wane.'
  );
  assert.equal(fedHeadline.isMacroFallback, true);
  assert.notEqual(fedHeadline.primary.symbol, 'CL.1');
});
