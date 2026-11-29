/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const watchlists = pgTable(
  'watchlists',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    symbol: text('symbol').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('watchlists_user_symbol_idx').on(table.userId, table.symbol)]
);

export const newsArticles = pgTable('news_articles', {
  id: serial('id').primaryKey(),
  articleId: text('article_id').notNull().unique(),
  guid: text('guid'),
  url: text('url'),
  urlKey: text('url_key').unique(),
  headlineKey: text('headline_key').notNull().unique(),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  source: text('source').notNull(),
  pubDate: text('pub_date'),
  primarySymbol: text('primary_symbol').notNull(),
  primarySector: text('primary_sector').notNull(),
  impact: text('impact').notNull(),
  impactScore: integer('impact_score').notNull(),
  volatilityScore: integer('volatility_score').notNull(),
  primaryAction: text('primary_action').notNull(),
  payloadJson: jsonb('payload_json').notNull(),
  fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
});

export const finnhubQuotes = pgTable('finnhub_quotes', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull(),
  finnhubSymbol: text('finnhub_symbol').notNull(),
  source: text('source').notNull(),
  currentPrice: doublePrecision('current_price').notNull(),
  change: doublePrecision('change'),
  changePct: doublePrecision('change_pct'),
  high: doublePrecision('high').notNull(),
  low: doublePrecision('low').notNull(),
  open: doublePrecision('open').notNull(),
  previousClose: doublePrecision('previous_close').notNull(),
  quoteTimestamp: integer('quote_timestamp').notNull(),
  rawJson: jsonb('raw_json').notNull(),
  fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
});

export const geminiSignals = pgTable('gemini_signals', {
  id: serial('id').primaryKey(),
  cacheKey: text('cache_key').notNull().unique(),
  signalKind: text('signal_kind').notNull(),
  articleId: text('article_id'),
  symbol: text('symbol').notNull(),
  model: text('model').notNull(),
  analysisSource: text('analysis_source').notNull(),
  headlineSentiment: text('headline_sentiment'),
  catalystType: text('catalyst_type'),
  marketTrend: text('market_trend'),
  timeSeriesAlignment: text('time_series_alignment'),
  confidence: doublePrecision('confidence').notNull(),
  volatilityScore: doublePrecision('volatility_score').notNull(),
  rationale: text('rationale').notNull(),
  featuresJson: jsonb('features_json'),
  responseJson: jsonb('response_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  watchlists: many(watchlists),
}));

export const watchlistsRelations = relations(watchlists, ({ one }) => ({
  owner: one(users, {
    fields: [watchlists.userId],
    references: [users.id],
  }),
}));
