import { route } from "@/lib/api";
import { retrieve, excerpt } from "@/lib/ai/retrieve";
import { understand } from "@/lib/ai/understand";
import { asUser } from "@/lib/db";

export const GET = route(async ({ req, user }) => {
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 300);
  if (q.length < 2) return { hits: [] };
  const hints = understand(q);
  const hits = await asUser(user.id, (sql) => retrieve(sql, q, { limit: 10, prefer: hints.compartments, preferTypes: hints.preferTypes }));
  return { hits: hits.map((h) => ({ ...h, snippet: excerpt(h.snippet, q) })) };
});
