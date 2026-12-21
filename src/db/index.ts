/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const isDatabaseConfigured = () =>
  Boolean(
    process.env.SQL_HOST &&
      process.env.SQL_USER &&
      process.env.SQL_PASSWORD &&
      process.env.SQL_DB_NAME
  );

const sqlHost = process.env.SQL_HOST?.trim() || undefined;
const isUnixSocketHost = Boolean(sqlHost && sqlHost.startsWith('/'));
const parsedSqlPort = Number(process.env.SQL_PORT || 5432);
const sqlPort = Number.isFinite(parsedSqlPort) && parsedSqlPort > 0 ? parsedSqlPort : 5432;
// Cloud SQL Auth Proxy and local Unix sockets handle transport security outside the socket
// and reject PostgreSQL SSL negotiation requests.
const sqlSsl =
  !isUnixSocketHost && process.env.SQL_SSL === 'true'
    ? { rejectUnauthorized: process.env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' }
    : undefined;

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: sqlHost,
      port: sqlPort,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ssl: sqlSsl,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
