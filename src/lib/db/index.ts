import fs from "node:fs";
import path from "node:path";
import { backendMode, databaseUrl, DATA_DIR } from "@/lib/config";

/** A handle that runs SQL inside one transaction, as one database role. */
export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}

export type DbRole =
  /** Every general route, the search index and the assistant. No rights on private_zone. */
  | "authenticated"
  /** Only the /api/private routes, only after a passphrase check. No rights on public data. */
  | "neural_vault";

export interface Driver {
  /** Run `fn` in a transaction as `role`, with `userId` as the RLS subject. */
  asUser<R>(userId: string, role: DbRole, fn: (sql: Sql) => Promise<R>): Promise<R>;
  /** Run as the connection owner. Migrations, provisioning and the audit only. */
  asAdmin<R>(fn: (sql: Sql) => Promise<R>): Promise<R>;
  /** Run a multi-statement script (migrations). */
  exec(script: string): Promise<void>;
  close(): Promise<void>;
}

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");
const LOCAL_SHIM = path.resolve(process.cwd(), "supabase/local/shim.sql");

export async function migrate(driver: Driver, opts: { localShim: boolean }) {
  if (opts.localShim) await driver.exec(fs.readFileSync(LOCAL_SHIM, "utf8"));
  await driver.exec(
    "create table if not exists public.neural_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const applied = new Set(
    (await driver.asAdmin((sql) => sql.query<{ name: string }>("select name from public.neural_migrations"))).map(
      (r) => r.name,
    ),
  );
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    await driver.exec(`begin;\n${body}\ninsert into public.neural_migrations (name) values ('${file}');\ncommit;`);
  }
}

type Globals = { __neuralDriver?: Promise<Driver> };
const g = globalThis as unknown as Globals;

async function create(): Promise<Driver> {
  if (backendMode() === "supabase") {
    const { createPostgresDriver } = await import("./postgres");
    // Migrations are applied explicitly in Supabase mode: `npm run db:migrate`.
    return createPostgresDriver(databaseUrl()!);
  }
  const { createPgliteDriver } = await import("./pglite");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const driver = await createPgliteDriver(path.join(DATA_DIR, "pgdata"));
  await migrate(driver, { localShim: true });
  return driver;
}

/** Process-wide driver. Cached on globalThis so dev hot reloads reuse it. */
export function getDriver(): Promise<Driver> {
  if (!g.__neuralDriver) {
    g.__neuralDriver = create().catch((err) => {
      g.__neuralDriver = undefined;
      throw err;
    });
  }
  return g.__neuralDriver;
}

export async function asUser<R>(userId: string, fn: (sql: Sql) => Promise<R>): Promise<R> {
  return (await getDriver()).asUser(userId, "authenticated", fn);
}

/** Private Zone access. Call only from code that has verified a vault session. */
export async function asVault<R>(userId: string, fn: (sql: Sql) => Promise<R>): Promise<R> {
  return (await getDriver()).asUser(userId, "neural_vault", fn);
}

export async function asAdmin<R>(fn: (sql: Sql) => Promise<R>): Promise<R> {
  return (await getDriver()).asAdmin(fn);
}

export function claimsFor(userId: string, role: DbRole) {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("invalid user id");
  return JSON.stringify({ sub: userId, role });
}
