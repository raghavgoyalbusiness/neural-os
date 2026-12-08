import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { backendMode, DATA_DIR } from "@/lib/config";
import { asVault } from "@/lib/db";
import { HttpError } from "@/lib/items";

/**
 * Server side of the Private Zone.
 *
 * The server never receives the passphrase, the data key or any plaintext.
 * It stores: KDF parameters, the data key wrapped by a passphrase-derived key,
 * a salted hash of a passphrase-derived auth token, and ciphertext entries.
 *
 * Every query in this file runs as the `neural_vault` database role. Entry
 * reads and writes additionally require a vault session cookie, which is only
 * issued after the auth token has been verified.
 */

export const VAULT_COOKIE = "neural_vault";
export const VAULT_SESSION_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 5 * 60;
export const MIN_KDF_ITERATIONS = 310_000;
const MAX_ENTRY_BYTES = 256 * 1024;

function sessionSecret(): Buffer {
  const env = process.env.VAULT_SESSION_SECRET;
  if (env && env.length >= 32) return Buffer.from(env);
  if (backendMode() === "supabase") throw new Error("VAULT_SESSION_SECRET (32+ characters) must be set in Supabase mode.");
  const file = path.join(DATA_DIR, "vault-session-secret");
  try {
    return Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex");
  } catch {
    const secret = crypto.randomBytes(32);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, secret.toString("hex"), { mode: 0o600 });
    return secret;
  }
}

export function issueVaultSession(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + VAULT_SESSION_SECONDS })).toString("base64url");
  const sig = crypto.createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyVaultSession(token: string | undefined, userId: string): boolean {
  if (!token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = crypto.createHmac("sha256", sessionSecret()).update(payload).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { uid: string; exp: number };
    return data.uid === userId && data.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

const b64 = (b: Uint8Array | Buffer) => Buffer.from(b).toString("base64");
const bytes = (s: unknown, label: string, min = 1, max = 4096) => {
  if (typeof s !== "string") throw new HttpError(400, `${label} is required`);
  const buf = Buffer.from(s, "base64");
  if (buf.length < min || buf.length > max) throw new HttpError(400, `${label} has an invalid length`);
  return buf;
};

function hashToken(token: Buffer, salt: Buffer) {
  return crypto.scryptSync(token, salt, 32);
}

async function log(sql: { query: (t: string, p?: unknown[]) => Promise<unknown[]> }, userId: string, event: string) {
  await sql.query("insert into private_zone.access_log (user_id, event) values ($1, $2)", [userId, event]);
}

export interface VaultStatus {
  configured: boolean;
  kdf: { name: string; iterations: number; salt: string } | null;
  lockedUntil: string | null;
  entryCount: number | null;
  lastUnlockedAt: string | null;
}

export async function vaultStatus(userId: string): Promise<VaultStatus> {
  return asVault(userId, async (sql) => {
    const rows = await sql.query<{ kdf: string; kdf_iterations: number; kdf_salt: Uint8Array; locked_until: Date | null }>(
      "select kdf, kdf_iterations, kdf_salt, locked_until from private_zone.vault_keys where user_id = $1",
      [userId],
    );
    if (!rows[0]) return { configured: false, kdf: null, lockedUntil: null, entryCount: null, lastUnlockedAt: null };
    const count = await sql.query<{ n: number }>("select count(*)::int as n from private_zone.private_entries");
    const last = await sql.query<{ at: Date }>("select at from private_zone.access_log where event = 'unlock' order by at desc limit 1");
    const r = rows[0];
    const locked = r.locked_until && new Date(r.locked_until) > new Date() ? new Date(r.locked_until).toISOString() : null;
    return {
      configured: true,
      kdf: { name: r.kdf, iterations: r.kdf_iterations, salt: b64(r.kdf_salt) },
      lockedUntil: locked,
      entryCount: count[0].n,
      lastUnlockedAt: last[0] ? new Date(last[0].at).toISOString() : null,
    };
  });
}

export interface VaultSetupInput {
  salt: string;
  iterations: number;
  wrappedKey: string;
  wrappedKeyIv: string;
  authToken: string;
}

export async function vaultSetup(userId: string, input: VaultSetupInput) {
  const salt = bytes(input.salt, "salt", 16, 64);
  const wrappedKey = bytes(input.wrappedKey, "wrappedKey", 32, 128);
  const wrappedKeyIv = bytes(input.wrappedKeyIv, "wrappedKeyIv", 12, 12);
  const token = bytes(input.authToken, "authToken", 32, 64);
  const iterations = Number(input.iterations);
  if (!Number.isInteger(iterations) || iterations < MIN_KDF_ITERATIONS || iterations > 5_000_000)
    throw new HttpError(400, `iterations must be at least ${MIN_KDF_ITERATIONS}`);
  const authSalt = crypto.randomBytes(16);
  await asVault(userId, async (sql) => {
    const existing = await sql.query("select 1 from private_zone.vault_keys where user_id = $1", [userId]);
    if (existing.length) throw new HttpError(409, "The Private Zone is already set up.");
    await sql.query(
      `insert into private_zone.vault_keys (user_id, kdf_iterations, kdf_salt, wrapped_key, wrapped_key_iv, auth_hash, auth_salt)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [userId, iterations, salt, wrappedKey, wrappedKeyIv, hashToken(token, authSalt), authSalt],
    );
    await log(sql, userId, "setup");
    await log(sql, userId, "unlock");
  });
}

export type UnlockResult =
  | { ok: true; wrappedKey: string; wrappedKeyIv: string }
  | { ok: false; reason: "not_configured" | "locked" | "wrong"; lockedUntil?: string; remaining?: number };

export async function vaultUnlock(userId: string, authToken: string): Promise<UnlockResult> {
  const token = bytes(authToken, "authToken", 32, 64);
  return asVault(userId, async (sql) => {
    const rows = await sql.query<{
      wrapped_key: Uint8Array;
      wrapped_key_iv: Uint8Array;
      auth_hash: Uint8Array;
      auth_salt: Uint8Array;
      failed_attempts: number;
      locked_until: Date | null;
    }>("select wrapped_key, wrapped_key_iv, auth_hash, auth_salt, failed_attempts, locked_until from private_zone.vault_keys where user_id = $1 for update", [userId]);
    const row = rows[0];
    if (!row) return { ok: false, reason: "not_configured" } as const;
    if (row.locked_until && new Date(row.locked_until) > new Date())
      return { ok: false, reason: "locked", lockedUntil: new Date(row.locked_until).toISOString() } as const;
    const expected = Buffer.from(row.auth_hash);
    const given = hashToken(token, Buffer.from(row.auth_salt));
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) {
      await sql.query("update private_zone.vault_keys set failed_attempts = 0, locked_until = null, updated_at = now() where user_id = $1", [userId]);
      await log(sql, userId, "unlock");
      return { ok: true, wrappedKey: b64(row.wrapped_key), wrappedKeyIv: b64(row.wrapped_key_iv) } as const;
    }
    const attempts = row.failed_attempts + 1;
    const lock = attempts >= MAX_ATTEMPTS ? new Date(Date.now() + LOCKOUT_SECONDS * 1000) : null;
    await sql.query("update private_zone.vault_keys set failed_attempts = $2, locked_until = $3::timestamptz, updated_at = now() where user_id = $1", [
      userId,
      lock ? 0 : attempts,
      lock ? lock.toISOString() : null,
    ]);
    await log(sql, userId, "unlock_failed");
    return lock
      ? ({ ok: false, reason: "locked", lockedUntil: lock.toISOString() } as const)
      : ({ ok: false, reason: "wrong", remaining: MAX_ATTEMPTS - attempts } as const);
  });
}

export async function vaultLock(userId: string) {
  await asVault(userId, (sql) => log(sql, userId, "lock"));
}

export interface CipherEntry {
  id: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
  updatedAt: string;
}

interface EntryRow {
  id: string;
  iv: Uint8Array;
  ciphertext: Uint8Array;
  created_at: Date;
  updated_at: Date;
}

const toEntry = (r: EntryRow): CipherEntry => ({
  id: r.id,
  iv: b64(r.iv),
  ciphertext: b64(r.ciphertext),
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

export async function listEntries(userId: string): Promise<CipherEntry[]> {
  return asVault(userId, async (sql) =>
    (await sql.query<EntryRow>("select id, iv, ciphertext, created_at, updated_at from private_zone.private_entries order by created_at desc")).map(toEntry),
  );
}

export async function createEntry(userId: string, input: { iv: string; ciphertext: string }): Promise<CipherEntry> {
  const iv = bytes(input.iv, "iv", 12, 12);
  const ciphertext = bytes(input.ciphertext, "ciphertext", 17, MAX_ENTRY_BYTES);
  return asVault(userId, async (sql) => {
    const rows = await sql.query<EntryRow>(
      "insert into private_zone.private_entries (user_id, iv, ciphertext) values ($1, $2, $3) returning id, iv, ciphertext, created_at, updated_at",
      [userId, iv, ciphertext],
    );
    return toEntry(rows[0]);
  });
}

export async function updateEntry(userId: string, id: string, input: { iv: string; ciphertext: string }): Promise<CipherEntry> {
  const iv = bytes(input.iv, "iv", 12, 12);
  const ciphertext = bytes(input.ciphertext, "ciphertext", 17, MAX_ENTRY_BYTES);
  return asVault(userId, async (sql) => {
    const rows = await sql.query<EntryRow>(
      "update private_zone.private_entries set iv = $2, ciphertext = $3, updated_at = now() where id = $1 returning id, iv, ciphertext, created_at, updated_at",
      [id, iv, ciphertext],
    );
    if (!rows[0]) throw new HttpError(404, "Entry not found");
    return toEntry(rows[0]);
  });
}

export async function deleteEntry(userId: string, id: string) {
  await asVault(userId, async (sql) => {
    const rows = await sql.query("delete from private_zone.private_entries where id = $1 returning id", [id]);
    if (!rows.length) throw new HttpError(404, "Entry not found");
  });
}

/**
 * Permanently delete everything: all ciphertext and the wrapped data key.
 * Without the key row, any copy of the ciphertext that survives elsewhere
 * (a database backup, for instance) cannot be decrypted.
 */
export async function wipeVault(userId: string): Promise<{ entries: number }> {
  return asVault(userId, async (sql) => {
    const gone = await sql.query("delete from private_zone.private_entries where user_id = $1 returning id", [userId]);
    await sql.query("delete from private_zone.vault_keys where user_id = $1", [userId]);
    await log(sql, userId, "wipe");
    return { entries: gone.length };
  });
}
