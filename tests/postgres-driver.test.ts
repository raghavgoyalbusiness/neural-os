import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, type Driver } from "@/lib/db";
import { createPostgresDriver } from "@/lib/db/postgres";
import { ALICE, BOB } from "./helpers";

/**
 * The driver Supabase mode uses (node-postgres over the wire protocol), run
 * against an embedded Postgres behind a socket. It proves the driver's
 * per-transaction role and claims handling; it is not a Supabase project.
 * Supabase provides the `auth` schema itself, so the local shim stands in.
 */
let db: PGlite;
let server: PGLiteSocketServer;
let driver: Driver;
const PORT = 54000 + Math.floor(Math.random() * 900);
const code = async (p: Promise<unknown>) => p.then(() => "ok", (e) => (e as { code?: string }).code || (e as Error).message);

beforeAll(async () => {
  db = await PGlite.create({ extensions: { vector } });
  await db.exec(fs.readFileSync(path.resolve("supabase/local/shim.sql"), "utf8"));
  server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1" });
  await server.start();
  // One embedded session sits behind the socket, so the pool is one connection.
  process.env.DATABASE_POOL_MAX = "1";
  driver = createPostgresDriver(`postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`);
  await migrate(driver, { localShim: false });
  for (const u of [ALICE, BOB]) {
    await driver.asAdmin((sql) => sql.query("insert into auth.users (id, email) values ($1, $2)", [u.id, u.email]));
  }
});

afterAll(async () => {
  await driver?.close();
  await server?.stop();
  await db?.close();
});

describe("node-postgres driver (the Supabase-mode driver)", () => {
  it("applies both migrations once", async () => {
    const rows = await driver.asAdmin((sql) => sql.query<{ name: string }>("select name from public.neural_migrations order by 1"));
    expect(rows.map((r) => r.name)).toEqual(["0001_schema.sql", "0002_private_zone.sql"]);
    await migrate(driver, { localShim: false });
  });

  it("the new-user trigger provisions nine compartments per user", async () => {
    const mine = await driver.asUser(ALICE.id, "authenticated", (sql) => sql.query<{ n: number }>("select count(*)::int as n from public.brain_compartments"));
    expect(mine[0].n).toBe(9);
  });

  it("row-level security separates users", async () => {
    await driver.asUser(ALICE.id, "authenticated", (sql) =>
      sql.query("insert into public.notes (user_id, compartment_id, title, content) select $1, id, 'Alice only', 'x' from public.brain_compartments where slug = 'ideas'", [ALICE.id]),
    );
    const bob = await driver.asUser(BOB.id, "authenticated", (sql) => sql.query("select title from public.notes"));
    expect(bob).toEqual([]);
    const forged = code(
      driver.asUser(BOB.id, "authenticated", (sql) =>
        sql.query("insert into public.notes (user_id, compartment_id, title, content) select $1, id, 'forged', 'x' from public.brain_compartments limit 1", [ALICE.id]),
      ),
    );
    expect(await forged).not.toBe("ok");
  });

  it("the general role is refused by the private schema, and the vault role by public data", async () => {
    expect(await code(driver.asUser(ALICE.id, "authenticated", (sql) => sql.query("select * from private_zone.private_entries")))).toBe("42501");
    expect(await code(driver.asUser(ALICE.id, "authenticated", (sql) => sql.query("select * from private_zone.vault_keys")))).toBe("42501");
    expect(await code(driver.asUser(ALICE.id, "neural_vault", (sql) => sql.query("select * from public.notes")))).toBe("42501");
    expect(await code(driver.asUser(ALICE.id, "neural_vault", (sql) => sql.query("select * from public.embeddings")))).toBe("42501");
  });

  it("role and claims do not leak from one transaction to the next", async () => {
    await driver.asUser(ALICE.id, "neural_vault", (sql) => sql.query("select 1"));
    const after = await driver.asAdmin((sql) => sql.query<{ r: string; c: string | null }>("select current_user as r, current_setting('request.jwt.claims', true) as c"));
    expect(after[0].r).not.toBe("neural_vault");
    expect(after[0].c || "").toBe("");
  });

  it("a failed statement rolls the transaction back", async () => {
    await code(
      driver.asUser(ALICE.id, "authenticated", async (sql) => {
        await sql.query("insert into public.notes (user_id, compartment_id, title, content) select $1, id, 'half done', 'x' from public.brain_compartments where slug = 'ideas'", [ALICE.id]);
        await sql.query("select * from private_zone.private_entries");
      }),
    );
    const rows = await driver.asUser(ALICE.id, "authenticated", (sql) => sql.query("select 1 from public.notes where title = 'half done'"));
    expect(rows).toEqual([]);
  });
});
