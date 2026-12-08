import { Pool, type PoolClient } from "pg";
import { claimsFor, type DbRole, type Driver, type Sql } from "./index";

/**
 * Supabase Postgres (or any Postgres) over the wire protocol. Works with the
 * transaction pooler: role and claims are SET LOCAL inside each transaction,
 * the same thing PostgREST does for the Data API.
 */
export function createPostgresDriver(connectionString: string): Driver {
  const url = new URL(connectionString);
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  url.searchParams.delete("sslmode");
  const pool = new Pool({
    connectionString: url.toString(),
    ssl: local ? undefined : { rejectUnauthorized: false },
    max: Number(process.env.DATABASE_POOL_MAX || 5),
  });

  const wrap = (client: PoolClient): Sql => ({
    async query<T>(text: string, params: unknown[] = []) {
      return (await client.query(text, params)).rows as T[];
    },
  });

  async function tx<R>(setup: ((c: PoolClient) => Promise<void>) | null, fn: (sql: Sql) => Promise<R>) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      if (setup) await setup(client);
      const result = await fn(wrap(client));
      await client.query("commit");
      return result;
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    asUser<R>(userId: string, role: DbRole, fn: (sql: Sql) => Promise<R>) {
      const claims = claimsFor(userId, role);
      return tx(async (c) => {
        await c.query("select set_config('request.jwt.claims', $1, true)", [claims]);
        await c.query(`set local role ${role}`);
      }, fn);
    },
    asAdmin<R>(fn: (sql: Sql) => Promise<R>) {
      return tx(null, fn);
    },
    async exec(script: string) {
      const client = await pool.connect();
      try {
        await client.query(script);
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}
