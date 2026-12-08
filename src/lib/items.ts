import { COMPARTMENT_BY_SLUG, isCompartmentSlug, type CompartmentSlug, type ItemType } from "@/lib/compartments";
import { asUser, type Sql } from "@/lib/db";
import { chunkText, getEmbedder, toVectorLiteral } from "@/lib/ai/embeddings";
import type { Item, ItemInput } from "@/lib/types";

interface TableMap {
  table: string;
  title: string;
  body: string;
  date: string | null;
  status?: boolean;
  progress?: boolean;
  /** meta key -> column */
  meta?: Record<string, string>;
}

/** Column names here are constants, never user input. */
export const TABLES: Record<ItemType, TableMap> = {
  memory: { table: "memories", title: "title", body: "content", date: "occurred_at" },
  note: { table: "notes", title: "title", body: "content", date: null, meta: { pinned: "pinned" } },
  project: { table: "projects", title: "name", body: "description", date: "due_date", status: true, progress: true },
  person: {
    table: "people",
    title: "name",
    body: "notes",
    date: "last_contact_at",
    meta: { relationship: "relationship", company: "company", role: "role", email: "email" },
  },
  goal: {
    table: "goals",
    title: "title",
    body: "description",
    date: "target_date",
    status: true,
    progress: true,
    meta: { horizon: "horizon" },
  },
  document: { table: "documents", title: "name", body: "description", date: null },
};

interface ItemRow {
  item_type: ItemType;
  id: string;
  slug: CompartmentSlug;
  title: string;
  body: string;
  category: string | null;
  tags: string[];
  item_date: Date | string | null;
  status: Item["status"];
  progress: number | null;
  meta: Record<string, unknown> | string;
  source: Item["source"];
  archived_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

const iso = (d: Date | string | null) => (d == null ? null : new Date(d).toISOString());

function toItem(r: ItemRow): Item {
  return {
    id: r.id,
    type: r.item_type,
    compartment: r.slug,
    title: r.title,
    body: r.body,
    category: r.category,
    tags: r.tags || [],
    date: iso(r.item_date),
    status: r.status,
    progress: r.progress,
    meta: typeof r.meta === "string" ? JSON.parse(r.meta) : r.meta || {},
    source: r.source,
    archived: r.archived_at != null,
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!,
  };
}

const SELECT = `select i.item_type, i.id, c.slug, i.title, i.body, i.category, i.tags, i.item_date, i.status,
                       i.progress, i.meta, i.source, i.archived_at, i.created_at, i.updated_at
                  from public.brain_items i join public.brain_compartments c on c.id = i.compartment_id`;

export interface ListOptions {
  compartment?: CompartmentSlug;
  type?: ItemType;
  archived?: boolean;
  limit?: number;
}

export async function listItemsWith(sql: Sql, opts: ListOptions = {}): Promise<Item[]> {
  const where: string[] = [opts.archived ? "i.archived_at is not null" : "i.archived_at is null"];
  const params: unknown[] = [];
  if (opts.compartment) {
    params.push(opts.compartment);
    where.push(`c.slug = $${params.length}`);
  }
  if (opts.type) {
    params.push(opts.type);
    where.push(`i.item_type = $${params.length}`);
  }
  params.push(Math.min(opts.limit ?? 300, 500));
  const rows = await sql.query<ItemRow>(
    `${SELECT} where ${where.join(" and ")}
      order by coalesce(i.item_date, i.created_at) desc, i.created_at desc limit $${params.length}`,
    params,
  );
  return rows.map(toItem);
}

export function listItems(userId: string, opts: ListOptions = {}) {
  return asUser(userId, (sql) => listItemsWith(sql, opts));
}

export async function getItemWith(sql: Sql, type: ItemType, id: string): Promise<Item | null> {
  const rows = await sql.query<ItemRow>(`${SELECT} where i.item_type = $1 and i.id = $2`, [type, id]);
  return rows[0] ? toItem(rows[0]) : null;
}

async function compartmentId(sql: Sql, slug: CompartmentSlug): Promise<string> {
  const rows = await sql.query<{ id: string }>("select id from public.brain_compartments where slug = $1", [slug]);
  if (!rows[0]) throw new HttpError(404, `Unknown compartment "${slug}"`);
  return rows[0].id;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function describe(item: Item): string {
  const m = item.meta as Record<string, string | undefined>;
  const bits: string[] = [];
  if (item.type === "person") {
    const who = [m.relationship, m.role && `${m.role}`, m.company && `at ${m.company}`].filter(Boolean).join(", ");
    if (who) bits.push(who);
  }
  if (item.type === "goal") bits.push(`${m.horizon === "long" ? "long-term" : "short-term"} goal, ${item.status}, ${item.progress ?? 0}% complete`);
  if (item.type === "project") bits.push(`project, ${item.status}, ${item.progress ?? 0}% complete`);
  if (item.category) bits.push(item.category);
  if (item.tags.length) bits.push(item.tags.join(", "));
  // Bracketed so readers can tell this metadata line from the body text.
  return bits.length ? `[${bits.join(" · ")}]` : "";
}

/**
 * (Re)build the search index rows for one general item. This is the only
 * writer to public.embeddings, and it only accepts the six general item types.
 */
export async function indexItem(sql: Sql, userId: string, item: Item, longText = ""): Promise<number> {
  await sql.query("delete from public.embeddings where source_type = $1 and source_id = $2", [item.type, item.id]);
  if (item.archived) return 0;
  const embedder = getEmbedder();
  const head = [describe(item), item.body].filter(Boolean).join("\n");
  const chunks = chunkText([head, longText].filter(Boolean).join("\n\n"));
  if (chunks.length === 0) chunks.push(item.title);
  const vectors = await embedder.embed(chunks.map((c) => `${item.title}\n${c}`));
  const cid = await compartmentId(sql, item.compartment);
  for (let i = 0; i < chunks.length; i++) {
    await sql.query(
      `insert into public.embeddings
         (user_id, compartment_id, source_type, source_id, chunk_index, title, content, item_date, model, embedding)
       values ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9, $10::vector)`,
      [userId, cid, item.type, item.id, i, item.title, chunks[i], item.date ?? item.createdAt, embedder.model, toVectorLiteral(vectors[i])],
    );
  }
  return chunks.length;
}

function normalise(input: ItemInput) {
  if (!isCompartmentSlug(input.compartment)) throw new HttpError(400, "Unknown compartment");
  if (!TABLES[input.type]) throw new HttpError(400, "Unknown item type");
  const title = (input.title || "").trim().slice(0, 200);
  if (!title) throw new HttpError(400, "A title is required");
  return { ...input, title, body: (input.body || "").trim().slice(0, 100_000) };
}

export async function createItemWith(sql: Sql, userId: string, raw: ItemInput, extra: Record<string, unknown> = {}, longText = "") {
  const input = normalise(raw);
  const map = TABLES[input.type];
  const cid = await compartmentId(sql, input.compartment);
  const cols: Record<string, unknown> = {
    user_id: userId,
    compartment_id: cid,
    [map.title]: input.title,
    [map.body]: input.body,
    category: input.category || null,
    tags: (input.tags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 12),
    source: input.source || "manual",
    ...extra,
  };
  if (map.date) cols[map.date] = input.date || (input.type === "memory" ? new Date().toISOString() : null);
  if (map.status && input.status) cols.status = input.status;
  if (map.progress && input.progress != null) cols.progress = clamp(input.progress);
  for (const [key, col] of Object.entries(map.meta || {})) {
    const v = input.meta?.[key];
    if (v != null && v !== "") cols[col] = v;
  }
  const names = Object.keys(cols);
  const rows = await sql.query<{ id: string }>(
    `insert into public.${map.table} (${names.join(", ")})
     values (${names.map((n, i) => `$${i + 1}${n === "tags" ? "::text[]" : ""}`).join(", ")}) returning id`,
    names.map((n) => cols[n]),
  );
  const item = (await getItemWith(sql, input.type, rows[0].id))!;
  await indexItem(sql, userId, item, longText);
  return item;
}

export function createItem(userId: string, input: ItemInput) {
  return asUser(userId, (sql) => createItemWith(sql, userId, input));
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

export interface ItemPatch {
  title?: string;
  body?: string;
  category?: string | null;
  tags?: string[];
  date?: string | null;
  status?: Item["status"];
  progress?: number | null;
  meta?: Record<string, unknown>;
  compartment?: CompartmentSlug;
  archived?: boolean;
}

export async function updateItem(userId: string, type: ItemType, id: string, patch: ItemPatch): Promise<Item> {
  const map = TABLES[type];
  if (!map) throw new HttpError(400, "Unknown item type");
  return asUser(userId, async (sql) => {
    const sets: string[] = [];
    const params: unknown[] = [];
    const set = (col: string, value: unknown, cast = "") => {
      params.push(value);
      sets.push(`${col} = $${params.length}${cast}`);
    };
    if (patch.title != null) {
      const t = patch.title.trim().slice(0, 200);
      if (!t) throw new HttpError(400, "A title is required");
      set(map.title, t);
    }
    if (patch.body != null) set(map.body, patch.body.trim().slice(0, 100_000));
    if (patch.category !== undefined) set("category", patch.category || null);
    if (patch.tags) set("tags", patch.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 12), "::text[]");
    if (patch.date !== undefined && map.date) set(map.date, patch.date || null, "::timestamptz");
    if (patch.status && map.status) set("status", patch.status);
    if (patch.progress != null && map.progress) set("progress", clamp(patch.progress));
    for (const [key, col] of Object.entries(map.meta || {})) {
      if (patch.meta && key in patch.meta) set(col, patch.meta[key] === "" ? null : patch.meta[key]);
    }
    if (patch.compartment) {
      if (!COMPARTMENT_BY_SLUG[patch.compartment]) throw new HttpError(400, "Unknown compartment");
      set("compartment_id", await compartmentId(sql, patch.compartment));
    }
    if (patch.archived !== undefined) set("archived_at", patch.archived ? new Date().toISOString() : null, "::timestamptz");
    if (sets.length) {
      params.push(id);
      const rows = await sql.query(`update public.${map.table} set ${sets.join(", ")} where id = $${params.length} returning id`, params);
      if (!rows.length) throw new HttpError(404, "Not found");
    }
    const item = await getItemWith(sql, type, id);
    if (!item) throw new HttpError(404, "Not found");
    let longText = "";
    if (type === "document") {
      const d = await sql.query<{ extracted_text: string }>("select extracted_text from public.documents where id = $1", [id]);
      longText = d[0]?.extracted_text || "";
    }
    await indexItem(sql, userId, item, longText);
    return item;
  });
}

export async function deleteItem(userId: string, type: ItemType, id: string): Promise<{ storagePath: string | null }> {
  const map = TABLES[type];
  if (!map) throw new HttpError(400, "Unknown item type");
  return asUser(userId, async (sql) => {
    let storagePath: string | null = null;
    if (type === "document") {
      const d = await sql.query<{ storage_path: string }>("select storage_path from public.documents where id = $1", [id]);
      storagePath = d[0]?.storage_path ?? null;
    }
    const rows = await sql.query(`delete from public.${map.table} where id = $1 returning id`, [id]);
    if (!rows.length) throw new HttpError(404, "Not found");
    return { storagePath };
  });
}
