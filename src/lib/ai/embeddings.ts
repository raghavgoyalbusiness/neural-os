import { EMBEDDING_DIMS, openaiConfig } from "@/lib/config";

export interface Embedder {
  /** Stored on every index row; queries only match rows from the same model. */
  model: string;
  provider: "openai" | "local";
  embed(texts: string[]): Promise<number[][]>;
}

const STOP = new Set(
  `a an and are as at be been but by can did do does for from had has have how i if in into is it its me my of on or our
   so that the their them then there these they this to was we were what when where which who why will with you your
   about just also than too very not no yes am im ive id up out over under again any some all each
   know find tell show give get got last next ago please thing things something anything`.split(/\s+/),
);

/**
 * A few hand-written concept groups. They let the on-device embedder treat
 * near-synonyms as related ("investor" ~ "funding"). This is lexical matching
 * with a small thesaurus, not a language model; the UI labels it as such.
 */
const CONCEPTS: string[][] = [
  ["investor", "investors", "funding", "fundraise", "fundraising", "raise", "vc", "angel", "seed", "round", "valuation", "term"],
  ["startup", "venture", "company", "business", "founder", "cofounder"],
  ["recycle", "recycling", "recycled", "waste", "circular", "plastic", "upcycle", "landfill", "compost"],
  ["beverage", "beverages", "drink", "drinks", "soda", "juice", "bottling", "bottle", "canning", "brewing"],
  ["manufacturing", "manufacture", "factory", "production", "plant", "supplier", "copacker"],
  ["goal", "goals", "ambition", "ambitions", "target", "aim", "objective", "milestone"],
  ["travel", "trip", "flight", "visit", "visited", "journey", "holiday", "vacation", "itinerary"],
  ["fitness", "gym", "workout", "exercise", "training", "run", "running", "lift", "lifting"],
  ["sleep", "slept", "rest", "bedtime", "insomnia"],
  ["book", "books", "read", "reading", "author", "chapter"],
  ["discuss", "discussed", "discussion", "talk", "talked", "conversation", "call", "meeting", "chat", "spoke", "catch"],
  ["idea", "ideas", "concept", "thought", "brainstorm"],
  ["friend", "friends", "family", "relationship", "partner"],
  ["learn", "learning", "course", "study", "skill", "research"],
  ["habit", "habits", "routine", "preference", "preferences"],
];
const CONCEPT_OF = new Map<string, string>();
CONCEPTS.forEach((group, i) => group.forEach((w) => CONCEPT_OF.set(w, `~c${i}`)));

export function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter((t) => t.length > 1 && !STOP.has(t));
}

function fnv(str: string, seed: number): number {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Signed feature hashing of words, concepts, bigrams and character trigrams. */
export function localEmbed(text: string): number[] {
  const vec = new Float64Array(EMBEDDING_DIMS);
  const counts = new Map<string, number>();
  const add = (feature: string, weight: number) => counts.set(feature, (counts.get(feature) || 0) + weight);
  const tokens = tokenize(text);
  const stems = tokens.map(stem);
  stems.forEach((s, i) => {
    add(`w:${s}`, 1);
    const concept = CONCEPT_OF.get(tokens[i]) || CONCEPT_OF.get(s);
    if (concept) add(concept, 0.8);
    if (i > 0) add(`b:${stems[i - 1]}_${s}`, 0.5);
    if (s.length >= 5) for (let k = 0; k + 3 <= s.length; k++) add(`t:${s.slice(k, k + 3)}`, 0.12);
  });
  for (const [feature, tf] of counts) {
    const idx = fnv(feature, 0) % EMBEDDING_DIMS;
    const sign = fnv(feature, 0x9e3779b9) & 1 ? 1 : -1;
    vec[idx] += sign * (1 + Math.log(1 + tf));
  }
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  // An all-zero vector has no direction; cosine distance on it is undefined.
  if (norm === 0) {
    vec[0] = 1;
    norm = 1;
  }
  return Array.from(vec, (v) => (v === 0 ? 0 : Number((v / norm).toFixed(5))));
}

const localEmbedder: Embedder = {
  model: "local-hash-v1",
  provider: "local",
  async embed(texts) {
    return texts.map(localEmbed);
  },
};

function openaiEmbedder(cfg: NonNullable<ReturnType<typeof openaiConfig>>): Embedder {
  return {
    model: cfg.embeddingModel,
    provider: "openai",
    async embed(texts) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += 64) {
        const batch = texts.slice(i, i + 64).map((t) => t.slice(0, 24000) || " ");
        const body: Record<string, unknown> = { model: cfg.embeddingModel, input: batch };
        if (cfg.embeddingModel.startsWith("text-embedding-3")) body.dimensions = EMBEDDING_DIMS;
        const res = await fetch(`${cfg.baseURL || "https://api.openai.com/v1"}/embeddings`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(`OpenAI embeddings failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
        const json = (await res.json()) as { data: { index: number; embedding: number[] }[] };
        const sorted = [...json.data].sort((a, b) => a.index - b.index);
        for (const row of sorted) {
          if (row.embedding.length !== EMBEDDING_DIMS)
            throw new Error(
              `Embedding model ${cfg.embeddingModel} returned ${row.embedding.length} dimensions; the index expects ${EMBEDDING_DIMS}.`,
            );
          out.push(row.embedding);
        }
      }
      return out;
    },
  };
}

export function getEmbedder(): Embedder {
  const cfg = openaiConfig();
  return cfg ? openaiEmbedder(cfg) : localEmbedder;
}

export function toVectorLiteral(v: number[]): string {
  return `[${v.join(",")}]`;
}

/** OR-query for Postgres full-text search, built from the content words. */
export function toTsQuery(text: string): string {
  const words = [...new Set(tokenize(text))].filter((w) => /^[a-z0-9]+$/.test(w)).slice(0, 24);
  return words.join(" | ");
}

export function chunkText(text: string, size = 1000, overlap = 150, maxChunks = 40): string[] {
  const clean = text.replace(/\s+\n/g, "\n").replace(/[ \t]+/g, " ").trim();
  if (clean.length <= size) return clean ? [clean] : [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length && chunks.length < maxChunks) {
    let end = Math.min(clean.length, start + size);
    if (end < clean.length) {
      const cut = Math.max(clean.lastIndexOf("\n", end), clean.lastIndexOf(". ", end));
      if (cut > start + size * 0.5) end = cut + 1;
    }
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = end - overlap;
  }
  return chunks.filter(Boolean);
}
