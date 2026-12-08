import path from "node:path";

/**
 * Runtime mode is decided by environment variables alone.
 *
 *  - Local mode (default, zero config): embedded Postgres (PGlite + pgvector)
 *    under ./.neural, a single local account, files on disk.
 *  - Supabase mode: set DATABASE_URL + NEXT_PUBLIC_SUPABASE_URL +
 *    NEXT_PUBLIC_SUPABASE_ANON_KEY. Auth, Postgres and Storage come from
 *    Supabase; the same migrations and the same queries run.
 *  - AI: set OPENAI_API_KEY for OpenAI embeddings + chat. Without it the app
 *    uses an on-device lexical embedder and extractive answers, and says so.
 */
export const DATA_DIR = path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.NEURAL_DATA_DIR || ".neural");

export const LOCAL_USER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "you@neural.local",
};

export function databaseUrl(): string | null {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || null;
}

export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url, anonKey, serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || null };
}

export type BackendMode = "local" | "supabase";

export function backendMode(): BackendMode {
  return supabaseConfig() && databaseUrl() ? "supabase" : "local";
}

export function openaiConfig() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  return {
    apiKey,
    baseURL: process.env.OPENAI_BASE_URL || undefined,
    chatModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
    embeddingModel: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
    visionModel: process.env.OPENAI_VISION_MODEL || process.env.OPENAI_MODEL || "gpt-4o-mini",
  };
}

export const EMBEDDING_DIMS = 1536;
export const STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "neural-documents";
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
