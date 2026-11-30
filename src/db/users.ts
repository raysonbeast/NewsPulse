/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { and, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import { users, watchlists } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string) {
  if (!isDatabaseConfigured()) {
    throw new Error('Database is not configured.');
  }
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user record.', { cause: error });
  }
}

export async function getUserWatchlist(uid: string, email: string): Promise<string[]> {
  try {
    const user = await getOrCreateUser(uid, email);
    const rows = await db
      .select({ symbol: watchlists.symbol })
      .from(watchlists)
      .where(eq(watchlists.userId, user.id))
      .orderBy(desc(watchlists.createdAt));
    return rows.map((r) => r.symbol);
  } catch (error) {
    console.error('Database query failed in getUserWatchlist:', error);
    throw new Error('Failed to load user watchlist.', { cause: error });
  }
}

export async function addUserWatchlistSymbol(uid: string, email: string, symbol: string) {
  try {
    const user = await getOrCreateUser(uid, email);
    await db
      .insert(watchlists)
      .values({
        userId: user.id,
        symbol,
      })
      .onConflictDoNothing();
    return getUserWatchlist(uid, email);
  } catch (error) {
    console.error('Database query failed in addUserWatchlistSymbol:', error);
    throw new Error('Failed to save watchlist symbol.', { cause: error });
  }
}

export async function removeUserWatchlistSymbol(uid: string, email: string, symbol: string) {
  try {
    const user = await getOrCreateUser(uid, email);
    await db
      .delete(watchlists)
      .where(and(eq(watchlists.userId, user.id), eq(watchlists.symbol, symbol)));
    return getUserWatchlist(uid, email);
  } catch (error) {
    console.error('Database query failed in removeUserWatchlistSymbol:', error);
    throw new Error('Failed to remove watchlist symbol.', { cause: error });
  }
}
