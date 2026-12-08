/**
 * Applies supabase/migrations/*.sql to the database in DATABASE_URL and makes
 * sure the private storage bucket exists. Run with `npm run db:migrate`.
 * Local mode does not need this: the embedded database migrates itself.
 */
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

for (const file of [".env.local", ".env"]) {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

async function main() {
  const { databaseUrl, STORAGE_BUCKET, supabaseConfig } = await import("../src/lib/config");
  const { migrate } = await import("../src/lib/db");
  const { createPostgresDriver } = await import("../src/lib/db/postgres");

  const url = databaseUrl();
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  const driver = createPostgresDriver(url);
  try {
    await migrate(driver, { localShim: false });
    const applied = await driver.asAdmin((sql) => sql.query<{ name: string }>("select name from public.neural_migrations order by 1"));
    console.log(`Migrations applied: ${applied.map((r) => r.name).join(", ")}`);

    // The app switches into these two roles per request; confirm this connection may.
    const probe = "00000000-0000-4000-8000-000000000000";
    for (const role of ["authenticated", "neural_vault"] as const) {
      try {
        await driver.asUser(probe, role, (sql) => sql.query("select 1"));
        console.log(`Role check: can act as ${role}`);
      } catch (err) {
        throw new Error(`The database user in DATABASE_URL cannot SET ROLE ${role}: ${(err as Error).message}. Use the project's postgres user.`);
      }
    }
    const [leak] = await driver.asAdmin((sql) =>
      sql.query<{ general: boolean }>("select has_schema_privilege('authenticated', 'private_zone', 'usage') as general"),
    );
    if (leak.general) throw new Error("The authenticated role has access to the private_zone schema. Do not run the app until this is revoked.");
    console.log("Privacy check: the general role has no access to the private_zone schema");
  } finally {
    await driver.close();
  }

  const cfg = supabaseConfig();
  if (!cfg?.serviceKey) {
    console.log("Storage: skipped (set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to create the bucket).");
    return;
  }
  const storage = createClient(cfg.url, cfg.serviceKey, { auth: { persistSession: false } }).storage;
  const { error } = await storage.createBucket(STORAGE_BUCKET, { public: false });
  if (error && !/already exists/i.test(error.message)) throw new Error(`Could not create bucket ${STORAGE_BUCKET}: ${error.message}`);
  console.log(`Storage: private bucket "${STORAGE_BUCKET}" ${error ? "already exists" : "created"}`);
}

main().catch((err) => {
  console.error(`\nMigration failed: ${(err as Error).message}`);
  process.exit(1);
});
