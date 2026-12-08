import type { CompartmentSlug, ItemType } from "@/lib/compartments";
import type { Sql } from "@/lib/db";
import type { SearchHit } from "@/lib/types";
import { getEmbedder, stem, tokenize, toTsQuery, toVectorLiteral } from "./embeddings";

export interface RetrieveOptions {
  limit?: number;
  compartments?: CompartmentSlug[];
  /** Compartments to favour without excluding the rest. */
  prefer?: CompartmentSlug[];
  /** Item types to favour, e.g. memories for "what did we discuss". */
  preferTypes?: ItemType[];
  dateFrom?: Date | null;
  dateTo?: Date | null;
}

interface Row {
  source_type: ItemType;
  source_id: string;
  slug: CompartmentSlug;
  title: string;
  content: string;
  item_date: Date | string | null;
  similarity: number;
  text_rank: number;
}

/**
 * Hybrid retrieval over public.embeddings, run as the `authenticated` role.
 * That role cannot see the private_zone schema, and the index has no rows for
 * it, so nothing private can surface here whatever the query says.
 */
export async function retrieve(sql: Sql, query: string, opts: RetrieveOptions = {}): Promise<SearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const limit = opts.limit ?? 8;
  const embedder = getEmbedder();
  const [vector] = await embedder.embed([q]);
  const rows = await sql.query<Row>(
    `select m.source_type, m.source_id, c.slug, m.title, m.content, m.item_date, m.similarity, m.text_rank
       from public.match_memories($1::vector, $2, $3, $4, 
              (select array_agg(id) from public.brain_compartments where $5::text[] is not null and slug = any ($5::text[])),
              $6::timestamptz, $7::timestamptz) m
       join public.brain_compartments c on c.id = m.compartment_id`,
    [
      toVectorLiteral(vector),
      toTsQuery(q),
      embedder.model,
      limit,
      opts.compartments?.length ? opts.compartments : null,
      opts.dateFrom ? opts.dateFrom.toISOString() : null,
      opts.dateTo ? opts.dateTo.toISOString() : null,
    ],
  );
  const terms = [...new Set(tokenize(q).map(stem))];
  const best = new Map<string, SearchHit>();
  for (const r of rows) {
    const text = Number(r.text_rank) || 0;
    const sim = Math.max(0, Number(r.similarity) || 0);
    let score = sim + 0.6 * text;
    // The on-device embedder hashes features into a fixed space, so unrelated
    // text can collide into a small similarity. Require a real word match, or
    // a similarity too high to be a collision.
    if (embedder.provider === "local") {
      if (text === 0 && sim < 0.22) continue;
      // Sharing one ordinary word with a longer question is a coincidence, not an answer.
      if (terms.length >= 3 && sim < 0.3) {
        const hay = new Set(tokenize(`${r.title} ${r.content}`).map(stem));
        const covered = terms.filter((t) => hay.has(t)).length;
        if (covered < 2) continue;
      }
    }
    if (opts.prefer?.includes(r.slug)) score += 0.06;
    if (opts.preferTypes?.includes(r.source_type)) score += 0.18;
    const key = `${r.source_type}:${r.source_id}`;
    const prev = best.get(key);
    if (!prev || score > prev.score) {
      best.set(key, {
        type: r.source_type,
        id: r.source_id,
        compartment: r.slug,
        title: r.title,
        snippet: r.content,
        date: r.item_date ? new Date(r.item_date).toISOString() : null,
        score,
      });
    }
  }
  const ranked = [...best.values()].sort((a, b) => b.score - a.score);
  if (!ranked.length) return [];
  // Drop the long tail: unrelated rows still have a small non-zero similarity.
  const floor = Math.max(embedder.provider === "openai" ? 0.22 : 0.12, ranked[0].score * 0.45);
  return ranked.filter((h) => h.score >= floor).slice(0, limit);
}

/** Trim a chunk around the first query word it contains. */
const DESCRIPTOR = /^\[([^\]\n]*)\]\n?/;

/** The metadata line an indexed chunk starts with (role, status, category, tags), if any. */
export function descriptor(content: string): string {
  return DESCRIPTOR.exec(content)?.[1] ?? "";
}

export function excerpt(content: string, query: string, length = 220): string {
  const flat = content.replace(DESCRIPTOR, "").replace(/\s+/g, " ").trim();
  if (flat.length <= length) return flat;
  const words = query.toLowerCase().match(/[a-z0-9]{4,}/g) || [];
  const lower = flat.toLowerCase();
  let at = -1;
  for (const w of words) {
    at = lower.indexOf(w);
    if (at >= 0) break;
  }
  const start = at < 0 ? 0 : Math.max(0, at - 60);
  return `${start > 0 ? "…" : ""}${flat.slice(start, start + length).trim()}${start + length < flat.length ? "…" : ""}`;
}
