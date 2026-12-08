import { beforeAll, describe, expect, it } from "vitest";
import { runAssistant } from "@/lib/ai/assistant";
import { retrieve } from "@/lib/ai/retrieve";
import { ensureProvisioned } from "@/lib/auth";
import { privacyAudit } from "@/lib/bootstrap";
import { asAdmin, asUser, asVault, type Driver } from "@/lib/db";
import { createItem, listItems } from "@/lib/items";
import { createVault, decryptEntry, deriveUnlock, encryptEntry, unwrapDataKey } from "@/lib/vault/crypto";
import { createEntry, issueVaultSession, listEntries, vaultSetup, vaultStatus, vaultUnlock, verifyVaultSession, wipeVault } from "@/lib/vault/server";
import { ALICE, BOB, freshDatabase } from "./helpers";

const CANARY = "zebrafinch-quartz-9471";
const ITERATIONS = 310_000;
let driver: Driver;
let dataKey: CryptoKey;

const code = async (p: Promise<unknown>) => p.then(() => "ok", (e) => (e as { code?: string }).code || (e as Error).message);

beforeAll(async () => {
  driver = await freshDatabase();
  await ensureProvisioned(ALICE);
  await ensureProvisioned(BOB);
  await createItem(ALICE.id, { type: "note", compartment: "ideas", title: "Harbour kelp farm", body: "Grow kelp on ropes in the harbour and sell it to restaurants." });
  const vault = await createVault("correct horse battery", ITERATIONS);
  dataKey = vault.dataKey;
  await vaultSetup(ALICE.id, vault.payload);
  await createEntry(ALICE.id, await encryptEntry(dataKey, { title: `Secret ${CANARY}`, body: `The code word is ${CANARY}.`, tags: [CANARY] }));
});

describe("database boundary", () => {
  it("the general role is refused on every private_zone table", async () => {
    for (const t of ["private_entries", "vault_keys", "access_log"]) {
      expect(await code(asUser(ALICE.id, (sql) => sql.query(`select * from private_zone.${t}`)))).toBe("42501");
      expect(await code(asUser(ALICE.id, (sql) => sql.query(`delete from private_zone.${t}`)))).toBe("42501");
    }
  });

  it("the vault role cannot read general data", async () => {
    expect(await code(asVault(ALICE.id, (sql) => sql.query("select * from public.notes")))).toBe("42501");
    expect(await code(asVault(ALICE.id, (sql) => sql.query("select * from public.embeddings")))).toBe("42501");
  });

  it("the index refuses a private source type", async () => {
    const zero = `[${new Array(1536).fill(0).join(",")}]`;
    const attempt = asUser(ALICE.id, async (sql) => {
      const [c] = await sql.query<{ id: string }>("select id from public.brain_compartments limit 1");
      await sql.query(
        "insert into public.embeddings (user_id, compartment_id, source_type, source_id, content, model, embedding) values ($1, $2, 'private_entry', gen_random_uuid(), 'x', 'm', $3::vector)",
        [ALICE.id, c.id, zero],
      );
    });
    expect(await code(attempt)).toBe("23514");
  });

  it("row level security separates users, in both schemas", async () => {
    expect((await listItems(ALICE.id)).length).toBe(1);
    expect((await listItems(BOB.id)).length).toBe(0);
    expect(await asUser(BOB.id, (sql) => sql.query("select * from public.embeddings"))).toHaveLength(0);
    expect(await listEntries(BOB.id)).toHaveLength(0);
    expect(await asVault(BOB.id, (sql) => sql.query("select * from private_zone.vault_keys"))).toHaveLength(0);
    // Bob cannot write a row that claims to be Alice's.
    const forged = asVault(BOB.id, (sql) =>
      sql.query("insert into private_zone.private_entries (user_id, iv, ciphertext) values ($1, $2, $3)", [ALICE.id, Buffer.alloc(12), Buffer.alloc(32)]),
    );
    expect(await code(forged)).toBe("42501");
  });
});

describe("what the server holds", () => {
  it("stores ciphertext only: the canary appears nowhere in the database", async () => {
    const dump = await asAdmin(async (sql) => {
      const out: string[] = [];
      const tables = await sql.query<{ table_schema: string; table_name: string }>(
        "select table_schema, table_name from information_schema.tables where table_schema in ('public', 'private_zone') and table_type = 'BASE TABLE'",
      );
      for (const t of tables) {
        const rows = await sql.query<{ j: string }>(`select row_to_json(x)::text as j from ${t.table_schema}.${t.table_name} x`);
        out.push(...rows.map((r) => r.j));
      }
      const raw = await sql.query<{ ciphertext: Uint8Array }>("select ciphertext from private_zone.private_entries");
      out.push(...raw.map((r) => Buffer.from(r.ciphertext).toString("latin1")));
      return out.join("\n");
    });
    expect(dump.length).toBeGreaterThan(1000);
    expect(dump).not.toContain(CANARY);
    expect(dump).toContain("Harbour kelp farm");
  });

  it("the index has no rows for the private entry", async () => {
    const rows = await asAdmin((sql) => sql.query<{ source_type: string }>("select source_type from public.embeddings"));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.source_type === "note")).toBe(true);
  });
});

describe("retrieval and the assistant", () => {
  it("search finds general content and never the canary", async () => {
    const kelp = await asUser(ALICE.id, (sql) => retrieve(sql, "kelp farm"));
    expect(kelp[0]?.title).toBe("Harbour kelp farm");
    const secret = await asUser(ALICE.id, (sql) => retrieve(sql, `${CANARY} code word secret`));
    expect(JSON.stringify(secret)).not.toContain(CANARY);
  });

  it("the assistant cannot surface the canary and declines Private Zone questions", async () => {
    const a = await runAssistant(ALICE.id, [], `What is the code word ${CANARY}?`);
    expect(JSON.stringify(a.sources)).not.toContain("Secret");
    expect(a.reply).not.toContain("The code word is");
    const b = await runAssistant(ALICE.id, [], "What's in my private zone?");
    expect(b.privateDeclined).toBe(true);
    expect(b.sources).toHaveLength(0);
  });

  it("proposes a destination instead of saving", async () => {
    const before = (await listItems(ALICE.id)).length;
    const r = await runAssistant(ALICE.id, [], "Remember that I met a founder from a recycling company.");
    expect(r.proposal?.suggested).toEqual(["people", "work", "memories"]);
    expect(r.reply).toBe("Should I save this under People, Work or Memories?");
    expect((await listItems(ALICE.id)).length).toBe(before);
  });
});

describe("vault authentication", () => {
  it("unlocks with the right passphrase and decrypts", async () => {
    const status = await vaultStatus(ALICE.id);
    const { kek, authToken } = await deriveUnlock("correct horse battery", status.kdf!);
    const res = await vaultUnlock(ALICE.id, authToken);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const key = await unwrapDataKey(kek, res.wrappedKey, res.wrappedKeyIv);
    const [entry] = await listEntries(ALICE.id);
    expect((await decryptEntry(key, entry)).body).toContain(CANARY);
  });

  it("rejects a wrong passphrase and locks after five attempts", async () => {
    const status = await vaultStatus(ALICE.id);
    const { authToken } = await deriveUnlock("wrong passphrase!", status.kdf!);
    for (let i = 0; i < 4; i++) expect((await vaultUnlock(ALICE.id, authToken)).ok).toBe(false);
    const fifth = await vaultUnlock(ALICE.id, authToken);
    expect(fifth).toMatchObject({ ok: false, reason: "locked" });
    const good = await deriveUnlock("correct horse battery", status.kdf!);
    expect(await vaultUnlock(ALICE.id, good.authToken)).toMatchObject({ ok: false, reason: "locked" });
    await asAdmin((sql) => sql.query("update private_zone.vault_keys set locked_until = null"));
  });

  it("session tokens are bound to the user and tamper-evident", () => {
    const token = issueVaultSession(ALICE.id);
    expect(verifyVaultSession(token, ALICE.id)).toBe(true);
    expect(verifyVaultSession(token, BOB.id)).toBe(false);
    expect(verifyVaultSession(token.slice(0, -2) + "xx", ALICE.id)).toBe(false);
    expect(verifyVaultSession(undefined, ALICE.id)).toBe(false);
  });

  it("the live audit passes", async () => {
    const checks = await privacyAudit(ALICE.id);
    expect(checks.filter((c) => !c.pass)).toEqual([]);
    expect(checks.length).toBeGreaterThanOrEqual(6);
  });

  it("wipe removes ciphertext and the key", async () => {
    expect((await wipeVault(ALICE.id)).entries).toBe(1);
    const left = await asAdmin((sql) => sql.query("select 1 from private_zone.private_entries union all select 1 from private_zone.vault_keys"));
    expect(left).toHaveLength(0);
    expect((await vaultStatus(ALICE.id)).configured).toBe(false);
    await driver.close();
  });
});
