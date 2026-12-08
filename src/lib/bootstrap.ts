import type { ItemType } from "@/lib/compartments";
import { backendMode, openaiConfig } from "@/lib/config";
import type { SessionUser } from "@/lib/auth";
import { asAdmin, asUser, type Sql } from "@/lib/db";
import { getEmbedder } from "@/lib/ai/embeddings";
import { seedSampleData } from "@/lib/seed";
import type { Bootstrap, Preferences, StorageStats, SystemStatus } from "@/lib/types";
import { vaultStatus } from "@/lib/vault/server";

export function systemStatus(): SystemStatus {
  const cfg = openaiConfig();
  return {
    backend: backendMode(),
    ai: cfg
      ? { provider: "openai", chatModel: cfg.chatModel, embeddingModel: cfg.embeddingModel }
      : { provider: "local", chatModel: "extractive (no model)", embeddingModel: getEmbedder().model },
  };
}

interface PrefRow {
  wave_mode: Preferences["waveMode"];
  focus_mode: boolean;
  focus_started_at: Date | null;
  active_workspace: string | null;
  storage_quota_bytes: number | string | bigint;
  sample_data_loaded: boolean;
}

export async function readPreferences(sql: Sql): Promise<Preferences> {
  const rows = await sql.query<PrefRow>("select * from public.user_preferences limit 1");
  const r = rows[0];
  return {
    waveMode: r?.wave_mode ?? "focus",
    focusMode: r?.focus_mode ?? false,
    focusStartedAt: r?.focus_started_at ? new Date(r.focus_started_at).toISOString() : null,
    activeWorkspace: r?.active_workspace ?? null,
    storageQuotaBytes: Number(r?.storage_quota_bytes ?? 1073741824),
    sampleDataLoaded: r?.sample_data_loaded ?? false,
  };
}

export async function readStorage(sql: Sql, quotaBytes: number): Promise<StorageStats> {
  const [docs] = await sql.query<{ bytes: string; text: string }>(
    "select coalesce(sum(size_bytes), 0)::text as bytes, coalesce(sum(octet_length(extracted_text)), 0)::text as text from public.documents",
  );
  const [items] = await sql.query<{ n: number; bytes: string }>(
    "select count(*)::int as n, coalesce(sum(octet_length(title) + octet_length(body)), 0)::text as bytes from public.brain_items",
  );
  // A vector(1536) is 4 bytes per dimension plus an 8 byte header.
  const [index] = await sql.query<{ n: number; bytes: string }>(
    "select count(*)::int as n, coalesce(sum(octet_length(content) + 1536 * 4 + 8), 0)::text as bytes from public.embeddings",
  );
  const documentBytes = Number(docs.bytes);
  const textBytes = Number(items.bytes) + Number(docs.text);
  const indexBytes = Number(index.bytes);
  return { quotaBytes, usedBytes: documentBytes + textBytes + indexBytes, documentBytes, textBytes, indexBytes, items: items.n, indexedChunks: index.n };
}

export async function readCounts(sql: Sql): Promise<Bootstrap["counts"]> {
  const rows = await sql.query<{ slug: string; item_type: ItemType; n: number }>(
    `select c.slug, i.item_type, count(*)::int as n
       from public.brain_items i join public.brain_compartments c on c.id = i.compartment_id
      where i.archived_at is null group by 1, 2`,
  );
  const out: Bootstrap["counts"] = {};
  for (const r of rows) (out[r.slug] ||= {})[r.item_type] = r.n;
  return out;
}

type Globals = { __neuralSeeding?: Map<string, Promise<unknown>> };
const g = globalThis as unknown as Globals;

export async function bootstrap(user: SessionUser): Promise<Bootstrap> {
  // Local mode opens with sample content so there is something to explore.
  if (backendMode() === "local") {
    const seeding = (g.__neuralSeeding ||= new Map());
    if (!seeding.has(user.id)) {
      seeding.set(
        user.id,
        (async () => {
          const prefs = await asUser(user.id, readPreferences);
          const [{ n }] = await asUser(user.id, (sql) => sql.query<{ n: number }>("select count(*)::int as n from public.brain_items"));
          if (!prefs.sampleDataLoaded && n === 0) await seedSampleData(user.id);
        })().catch((err) => {
          seeding.delete(user.id);
          throw err;
        }),
      );
    }
    await seeding.get(user.id);
  }
  const base = await asUser(user.id, async (sql) => {
    const preferences = await readPreferences(sql);
    const profile = await sql.query<{ display_name: string | null }>("select display_name from public.users limit 1");
    return {
      preferences,
      storage: await readStorage(sql, preferences.storageQuotaBytes),
      counts: await readCounts(sql),
      sampleItems: (await sql.query<{ n: number }>("select count(*)::int as n from public.brain_items where source = 'sample'"))[0].n,
      displayName: profile[0]?.display_name || "you",
    };
  });
  const vault = await vaultStatus(user.id);
  return {
    user: { id: user.id, email: user.email, displayName: base.displayName },
    status: systemStatus(),
    preferences: base.preferences,
    storage: base.storage,
    counts: base.counts,
    private: { configured: vault.configured },
    sampleItems: base.sampleItems,
  };
}

export interface AuditCheck {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

/**
 * Live checks of the privacy boundary, run against the real database on
 * request. Each one tries the thing that must not work and reports what the
 * database actually said.
 */
export async function privacyAudit(userId: string): Promise<AuditCheck[]> {
  const checks: AuditCheck[] = [];
  const code = (err: unknown) => (err as { code?: string })?.code || "";

  for (const table of ["private_entries", "vault_keys"]) {
    try {
      await asUser(userId, (sql) => sql.query(`select count(*) from private_zone.${table}`));
      checks.push({ id: `role-${table}`, label: `General role cannot read private_zone.${table}`, pass: false, detail: "The query succeeded. It must be refused." });
    } catch (err) {
      const denied = code(err) === "42501";
      checks.push({
        id: `role-${table}`,
        label: `General role cannot read private_zone.${table}`,
        pass: denied,
        detail: denied ? "Postgres refused the query: permission denied (42501)." : `Unexpected error: ${(err as Error).message}`,
      });
    }
  }

  try {
    await asUser(userId, async (sql) => {
      const [c] = await sql.query<{ id: string }>("select id from public.brain_compartments limit 1");
      await sql.query(
        `insert into public.embeddings (user_id, compartment_id, source_type, source_id, content, model, embedding)
         values ($1, $2, 'private_entry', gen_random_uuid(), 'audit probe', 'audit', $3::vector)`,
        [userId, c.id, `[${new Array(1536).fill(0).join(",")}]`],
      );
      throw new Error("insert-accepted");
    });
  } catch (err) {
    const rejected = code(err) === "23514";
    checks.push({
      id: "index-check",
      label: "Search index rejects private entries",
      pass: rejected,
      detail: rejected ? "Inserting a private entry into the index failed its CHECK constraint (23514)." : `Unexpected result: ${(err as Error).message}`,
    });
  }

  const admin = await asAdmin(async (sql) => {
    const cols = await sql.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'private_zone' and table_name = 'private_entries' order by ordinal_position",
    );
    const types = await sql.query<{ source_type: string }>("select distinct source_type from public.embeddings");
    const grants = await sql.query<{ grantee: string }>(
      "select distinct grantee from information_schema.role_table_grants where table_schema = 'private_zone' and grantee in ('anon', 'authenticated', 'PUBLIC')",
    );
    return { cols: cols.map((c) => c.column_name), types: types.map((t) => t.source_type), grants: grants.map((x) => x.grantee) };
  });
  const allowed = new Set(["id", "user_id", "iv", "ciphertext", "created_at", "updated_at"]);
  const extra = admin.cols.filter((c) => !allowed.has(c));
  checks.push({
    id: "ciphertext-only",
    label: "Private entries have no plaintext columns",
    pass: extra.length === 0 && admin.cols.includes("ciphertext"),
    detail: `Columns: ${admin.cols.join(", ")}.`,
  });
  checks.push({
    id: "index-contents",
    label: "Search index holds only general item types",
    pass: admin.types.every((t) => ["memory", "note", "project", "person", "goal", "document"].includes(t)),
    detail: admin.types.length ? `Indexed types: ${admin.types.sort().join(", ")}.` : "The index is empty.",
  });
  checks.push({
    id: "grants",
    label: "No grants on the private schema for general roles",
    pass: admin.grants.length === 0,
    detail: admin.grants.length ? `Found grants for: ${admin.grants.join(", ")}.` : "anon, authenticated and PUBLIC hold no table privileges in private_zone.",
  });
  return checks;
}
