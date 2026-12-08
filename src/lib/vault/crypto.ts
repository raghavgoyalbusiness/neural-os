/**
 * Private Zone cryptography. Runs in the browser (WebCrypto); also used by the
 * test suite under Node. Nothing in this file talks to the network.
 *
 *   passphrase ──PBKDF2-SHA-256 (600k)──▶ master
 *   master ──HKDF "kek"──▶ key-encryption key (AES-256-GCM)   stays in the browser
 *   master ──HKDF "auth"─▶ auth token                          sent to the server to unlock
 *   random 256-bit data key, wrapped by the KEK                stored on the server, wrapped
 *   entry JSON ──AES-256-GCM(data key, random IV)──▶ ciphertext stored on the server
 *
 * The auth token cannot be turned back into the KEK, so the server can verify
 * a passphrase without being able to unwrap the data key.
 */

export const KDF_ITERATIONS = 600_000;
const AAD = new TextEncoder().encode("neural-os/private-entry/v1");
const KEY_AAD = new TextEncoder().encode("neural-os/data-key/v1");

export interface PrivateEntryPlain {
  title: string;
  body: string;
  tags: string[];
}

export function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function random(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

async function deriveKeys(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const subtle = crypto.subtle;
  const material = await subtle.importKey("raw", new TextEncoder().encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const master = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, material, 256);
  const hkdf = await subtle.importKey("raw", master, "HKDF", false, ["deriveKey", "deriveBits"]);
  const info = (label: string) => new TextEncoder().encode(`neural-os/${label}`);
  const kek = await subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: info("kek") },
    hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const authToken = new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: info("auth") }, hkdf, 256));
  return { kek, authToken };
}

async function importDataKey(raw: Uint8Array<ArrayBuffer>) {
  // Non-extractable: page script can use the key but cannot read it back out.
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** First-time setup. Returns what the server stores and the in-memory key. */
export async function createVault(passphrase: string, iterations = KDF_ITERATIONS) {
  const salt = random(16);
  const { kek, authToken } = await deriveKeys(passphrase, salt, iterations);
  const raw = random(32);
  const wrappedKeyIv = random(12);
  const wrappedKey = await crypto.subtle.encrypt({ name: "AES-GCM", iv: wrappedKeyIv, additionalData: KEY_AAD }, kek, raw);
  const dataKey = await importDataKey(raw);
  raw.fill(0);
  return {
    dataKey,
    payload: {
      salt: toB64(salt),
      iterations,
      wrappedKey: toB64(wrappedKey),
      wrappedKeyIv: toB64(wrappedKeyIv),
      authToken: toB64(authToken),
    },
  };
}

/** Step one of unlock: derive the token the server checks, and keep the KEK. */
export async function deriveUnlock(passphrase: string, kdf: { salt: string; iterations: number }) {
  const { kek, authToken } = await deriveKeys(passphrase, fromB64(kdf.salt), kdf.iterations);
  return { kek, authToken: toB64(authToken) };
}

/** Step two: unwrap the data key the server handed back. Throws on a wrong passphrase. */
export async function unwrapDataKey(kek: CryptoKey, wrappedKey: string, wrappedKeyIv: string) {
  const raw = new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(wrappedKeyIv), additionalData: KEY_AAD }, kek, fromB64(wrappedKey)),
  );
  const key = await importDataKey(raw);
  raw.fill(0);
  return key;
}

export async function encryptEntry(dataKey: CryptoKey, entry: PrivateEntryPlain) {
  const iv = random(12);
  const plain = new TextEncoder().encode(JSON.stringify(entry));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD }, dataKey, plain);
  return { iv: toB64(iv), ciphertext: toB64(ciphertext) };
}

export async function decryptEntry(dataKey: CryptoKey, cipher: { iv: string; ciphertext: string }): Promise<PrivateEntryPlain> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(cipher.iv), additionalData: AAD }, dataKey, fromB64(cipher.ciphertext));
  const parsed = JSON.parse(new TextDecoder().decode(plain)) as Partial<PrivateEntryPlain>;
  return { title: String(parsed.title ?? ""), body: String(parsed.body ?? ""), tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : [] };
}

export function passphraseProblem(p: string): string | null {
  if (p.length < 10) return "Use at least 10 characters.";
  if (/^(.)\1+$/.test(p)) return "That is one character repeated.";
  return null;
}
