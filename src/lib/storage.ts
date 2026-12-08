import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { backendMode, DATA_DIR, STORAGE_BUCKET, supabaseConfig } from "@/lib/config";

/** File storage for general documents: disk in local mode, Supabase Storage otherwise. */
function bucket() {
  const cfg = supabaseConfig();
  if (!cfg?.serviceKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for document uploads in Supabase mode.");
  return createClient(cfg.url, cfg.serviceKey, { auth: { persistSession: false } }).storage.from(STORAGE_BUCKET);
}

function localPath(storagePath: string) {
  const root = path.join(DATA_DIR, "uploads");
  const full = path.resolve(root, storagePath);
  if (!full.startsWith(root + path.sep)) throw new Error("invalid storage path");
  return full;
}

export function makeStoragePath(userId: string, fileName: string) {
  const safe = fileName.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "file";
  return `${userId}/${crypto.randomUUID()}-${safe}`;
}

export async function putFile(storagePath: string, data: Uint8Array, contentType: string) {
  if (backendMode() === "supabase") {
    const { error } = await bucket().upload(storagePath, data, { contentType, upsert: false });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
    return;
  }
  const full = localPath(storagePath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, data);
}

export async function getFile(storagePath: string): Promise<Uint8Array> {
  if (backendMode() === "supabase") {
    const { data, error } = await bucket().download(storagePath);
    if (error || !data) throw new Error(`Storage download failed: ${error?.message}`);
    return new Uint8Array(await data.arrayBuffer());
  }
  return new Uint8Array(await fs.readFile(localPath(storagePath)));
}

export async function removeFile(storagePath: string) {
  try {
    if (backendMode() === "supabase") await bucket().remove([storagePath]);
    else await fs.rm(localPath(storagePath), { force: true });
  } catch (err) {
    console.error("[storage] could not remove", storagePath, err);
  }
}
