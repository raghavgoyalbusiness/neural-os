import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { claimsFor, type DbRole, type Driver, type Sql } from "./index";

/**
 * Embedded Postgres for local mode. PGlite is a single connection, so every
 * unit of work runs inside `db.transaction`, which PGlite serialises; role and
 * JWT claims are set with SET LOCAL and vanish at commit.
 */
export async function createPgliteDriver(dataDir?: string): Promise<Driver> {
  const db = await PGlite.create({ dataDir, extensions: { vector } });

  return {
    async asUser<R>(userId: string, role: DbRole, fn: (sql: Sql) => Promise<R>): Promise<R> {
      const claims = claimsFor(userId, role);
      return (await db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
        await tx.exec(`set local role ${role}`);
        return fn({
          async query<T>(text: string, params: unknown[] = []) {
            return (await tx.query<T>(text, params)).rows;
          },
        });
      })) as R;
    },
    async asAdmin<R>(fn: (sql: Sql) => Promise<R>): Promise<R> {
      return (await db.transaction(async (tx) =>
        fn({
          async query<T>(text: string, params: unknown[] = []) {
            return (await tx.query<T>(text, params)).rows;
          },
        }),
      )) as R;
    },
    async exec(script: string) {
      await db.exec(script);
    },
    async close() {
      await db.close();
    },
  };
}
