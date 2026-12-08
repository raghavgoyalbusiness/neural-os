import { COMPARTMENT_BY_SLUG, COMPARTMENTS, TYPE_LABEL, type CompartmentSlug, type ItemType } from "@/lib/compartments";
import { openaiConfig } from "@/lib/config";
import { asUser } from "@/lib/db";
import { listItemsWith } from "@/lib/items";
import type { AssistantReply, ChatTurn, Item, SaveProposal, SearchHit } from "@/lib/types";
import { descriptor, excerpt, retrieve } from "./retrieve";
import { rankCompartments, understand, type QueryHints } from "./understand";

const PRIVATE_RE = /\bprivate (zone|vault|entries|entry|notes?|stuff|section|area|compartment)\b|\bmy vault\b|\bprivately\b|\bin private\b/i;

const PRIVATE_REPLY =
  "I can't see or write to the Private Zone. Its entries are encrypted in your browser and are never embedded, indexed or sent to me, so I have nothing to retrieve. Open Private Zone from the sidebar and unlock it with your passphrase to read or add entries yourself. Anything you type to me here is handled as general content, so keep private details out of this chat.";

const SAVE_RE =
  /^\s*(?:please\s+|can you\s+|could you\s+)?(remember|save|store|log|record|note|jot down|keep in mind|don'?t forget|add|create|make|start)\b\s*(?:this|down)?[\s,:-]*(.*)$/is;

function titleFrom(text: string): string {
  let t = text.replace(/\s+/g, " ").trim().replace(/^(that|this|to|about)\s+/i, "");
  t = t.replace(/[.!?]+$/, "");
  if (t.length > 72) t = `${t.slice(0, 72).replace(/\s+\S*$/, "")}…`;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Decide whether a message is a request to store something, without a model. */
export function detectSave(message: string): SaveProposal | null {
  const m = message.match(SAVE_RE);
  if (!m) return null;
  const verb = m[1].toLowerCase();
  let rest = m[2].trim();
  if (!rest) return null;
  // "add/create/make/start" only count when they name a thing to create.
  let type: ItemType = verb === "note" || verb === "jot down" ? "note" : "memory";
  const made = rest.match(/^(?:a |an |the |new |my )*(note|project|goal|person|contact|memory|idea|reminder)\b\s*(?:called|named|titled|about|for|to|that|:|-)?\s*(.*)$/is);
  if (["add", "create", "make", "start"].includes(verb)) {
    if (!made) return null;
  }
  let forced: CompartmentSlug | null = null;
  if (made) {
    const noun = made[1].toLowerCase();
    type = noun === "contact" ? "person" : noun === "idea" || noun === "reminder" ? "note" : (noun as ItemType);
    if (noun === "idea") forced = "ideas";
    if (made[2].trim()) rest = made[2].trim();
  }
  // "…under/in/to Work" names the destination outright.
  const dest = rest.match(/\s+(?:under|in|into|to)\s+(?:my\s+)?(memories|work|goals|people|ideas|travel|personal|health|learning)\s*\.?$/i);
  if (dest) {
    forced = dest[1].toLowerCase() as CompartmentSlug;
    rest = rest.slice(0, dest.index).trim();
  }
  if (!rest) return null;
  const ranked = rankCompartments(rest).map((r) => r.slug);
  const fallback: CompartmentSlug[] =
    type === "goal" ? ["goals"] : type === "person" ? ["people"] : type === "project" ? ["work"] : ["memories"];
  const suggested = [...new Set([...(forced ? [forced] : []), ...ranked, ...fallback, "memories" as const])].slice(0, 3);
  const body = rest.replace(/^(that|this)\s+/i, "");
  return { type, title: titleFrom(rest), body: body.charAt(0).toUpperCase() + body.slice(1), suggested };
}

function names(slugs: CompartmentSlug[]): string {
  const n = slugs.map((s) => COMPARTMENT_BY_SLUG[s].name);
  if (n.length <= 1) return n[0] || "";
  return `${n.slice(0, -1).join(", ")} or ${n[n.length - 1]}`;
}

function when(date: string | null): string {
  if (!date) return "";
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function itemToHit(i: Item): SearchHit {
  return { type: i.type, id: i.id, compartment: i.compartment, title: i.title, snippet: i.body, date: i.date, score: 1 };
}

async function gather(userId: string, message: string, hints: QueryHints) {
  return asUser(userId, async (sql) => {
    let listed: Item[] = [];
    if (hints.listing && hints.type) {
      const all = await listItemsWith(sql, { type: hints.type, limit: 40 });
      const scoped = hints.type === "goal" || hints.type === "person" ? all : all.filter((i) => !hints.compartments.length || hints.compartments.includes(i.compartment));
      listed = (scoped.length ? scoped : all).filter((i) => i.status !== "done" || !/\b(current|active|open)\b/i.test(message));
    }
    let dated = false;
    let hits = await retrieve(sql, message, { limit: 6, prefer: hints.compartments, preferTypes: hints.preferTypes, dateFrom: hints.dateFrom, dateTo: hints.dateTo });
    if (hints.dateFrom) {
      dated = hits.length > 0;
      if (!hits.length) hits = await retrieve(sql, message, { limit: 6, prefer: hints.compartments, preferTypes: hints.preferTypes });
    }
    return { listed, hits, dated };
  });
}

function localAnswer(message: string, hints: QueryHints, ctx: Awaited<ReturnType<typeof gather>>): { reply: string; sources: SearchHit[] } {
  if (ctx.listed.length) {
    const label = TYPE_LABEL[hints.type!].many.toLowerCase();
    const lines = ctx.listed.slice(0, 10).map((i) => {
      const extra = [
        i.progress != null ? `${i.progress}%` : null,
        i.type === "goal" ? (i.meta.horizon === "long" ? "long-term" : "short-term") : null,
        i.date ? `${i.type === "goal" || i.type === "project" ? "due " : ""}${when(i.date)}` : null,
      ].filter(Boolean).join(" · ");
      return `• **${i.title}**${extra ? ` (${extra})` : ""}`;
    });
    return {
      reply: `You have ${ctx.listed.length} ${/\b(current|active)\b/i.test(message) ? "active " : ""}${label}:\n${lines.join("\n")}`,
      sources: ctx.listed.slice(0, 10).map(itemToHit),
    };
  }
  if (!ctx.hits.length) {
    return {
      reply: "I couldn't find anything in your brain that matches that. Try different words, or tell me to remember it and I'll ask where to file it.",
      sources: [],
    };
  }
  const [top, ...rest] = ctx.hits;
  const where = COMPARTMENT_BY_SLUG[top.compartment].name;
  const about = descriptor(top.snippet);
  const text = excerpt(top.snippet, message, 520);
  let lead = `From **${where}**${top.date ? `, ${when(top.date)}` : ""} — **${top.title}**${text ? `:\n${text}` : "."}${about ? `\nFiled as: ${about}` : ""}`;
  if (hints.dateLabel && !ctx.dated) lead = `Nothing is dated ${hints.dateLabel}, so here is the closest match.\n\n${lead}`;
  const related = rest.slice(0, 3).map((h) => `• **${h.title}** (${COMPARTMENT_BY_SLUG[h.compartment].name})`);
  return {
    reply: related.length ? `${lead}\n\nRelated:\n${related.join("\n")}` : lead,
    sources: ctx.hits,
  };
}

const HELP =
  "I can search everything in your brain except the Private Zone, and file new things for you. Ask me something like “What was the startup idea I had about recycling?” or say “Remember that I met a founder from a recycling company” and I'll ask where to save it.";

const SYSTEM = `You are NEURAL ASSISTANT, the interface to the user's personal knowledge base ("brain").
Answer only from the CONTEXT block. If the context does not contain the answer, say so plainly; never invent memories.
Mention which compartment a fact comes from. Be concise and direct.
You have no access to the user's Private Zone and must say so if asked about it.
Never save anything yourself. When the user asks you to remember, save, note or create something, fill "save" with a proposal:
choose the item type, write a short title, put the full detail in body, and list up to three likely compartments, best first.
The user will approve the destination. Otherwise set "save" to null.
Compartments: ${COMPARTMENTS.map((c) => `${c.slug} (${c.tagline})`).join("; ")}.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "save"],
  properties: {
    reply: { type: "string" },
    save: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          additionalProperties: false,
          required: ["type", "title", "body", "suggested"],
          properties: {
            type: { type: "string", enum: ["memory", "note", "project", "person", "goal"] },
            title: { type: "string" },
            body: { type: "string" },
            suggested: { type: "array", items: { type: "string", enum: COMPARTMENTS.map((c) => c.slug) } },
          },
        },
      ],
    },
  },
} as const;

async function openaiAnswer(
  cfg: NonNullable<ReturnType<typeof openaiConfig>>,
  history: ChatTurn[],
  message: string,
  ctx: Awaited<ReturnType<typeof gather>>,
): Promise<{ reply: string; proposal: SaveProposal | null }> {
  const blocks = [
    ...ctx.listed.slice(0, 20).map((i) => `[${COMPARTMENT_BY_SLUG[i.compartment].name} · ${i.type}${i.status ? ` · ${i.status}` : ""}${i.progress != null ? ` · ${i.progress}%` : ""}${i.date ? ` · ${when(i.date)}` : ""}] ${i.title}\n${i.body}`),
    ...ctx.hits.map((h) => `[${COMPARTMENT_BY_SLUG[h.compartment].name} · ${h.type}${h.date ? ` · ${when(h.date)}` : ""}] ${h.title}\n${h.snippet}`),
  ];
  const res = await fetch(`${cfg.baseURL || "https://api.openai.com/v1"}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.chatModel,
      messages: [
        { role: "system", content: SYSTEM },
        ...history.slice(-8).map((t) => ({ role: t.role, content: t.content.slice(0, 4000) })),
        {
          role: "user",
          content: `Today is ${new Date().toDateString()}.\n\nCONTEXT\n${blocks.length ? blocks.join("\n---\n") : "(nothing relevant was found)"}\n\nMESSAGE\n${message}`,
        },
      ],
      response_format: { type: "json_schema", json_schema: { name: "assistant_turn", strict: true, schema: SCHEMA } },
    }),
  });
  if (!res.ok) throw new Error(`OpenAI chat failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { choices: { message: { content: string | null; refusal?: string | null } }[] };
  const msg = json.choices[0]?.message;
  if (!msg?.content) throw new Error(msg?.refusal || "OpenAI returned an empty message");
  const parsed = JSON.parse(msg.content) as { reply: string; save: (Omit<SaveProposal, "suggested"> & { suggested: string[] }) | null };
  let proposal: SaveProposal | null = null;
  if (parsed.save && parsed.save.title.trim()) {
    const suggested = parsed.save.suggested.filter((s): s is CompartmentSlug => s in COMPARTMENT_BY_SLUG).slice(0, 3);
    proposal = { type: parsed.save.type, title: parsed.save.title.slice(0, 200), body: parsed.save.body, suggested: suggested.length ? suggested : ["memories"] };
  }
  return { reply: parsed.reply, proposal };
}

/**
 * One assistant turn. Reads only through `asUser` (role `authenticated`), and
 * never writes: a save is returned as a proposal the user has to approve.
 */
export async function runAssistant(userId: string, history: ChatTurn[], message: string): Promise<AssistantReply> {
  const text = message.trim().slice(0, 4000);
  const cfg = openaiConfig();
  const engine = cfg ? "openai" : "local";
  if (PRIVATE_RE.test(text)) return { reply: PRIVATE_REPLY, sources: [], proposal: null, engine, privateDeclined: true };

  const localProposal = detectSave(text);
  if (!cfg) {
    if (localProposal) {
      return {
        reply: `Should I save this under ${names(localProposal.suggested)}?`,
        sources: [],
        proposal: localProposal,
        engine,
      };
    }
    if (/^\s*(hi|hello|hey|help|what can you do|who are you)\b[\s!?.]*$/i.test(text)) return { reply: HELP, sources: [], proposal: null, engine };
    const hints = understand(text);
    const ctx = await gather(userId, text, hints);
    return { ...localAnswer(text, hints, ctx), proposal: null, engine };
  }

  const hints = understand(text);
  const ctx = await gather(userId, text, hints);
  const out = await openaiAnswer(cfg, history, text, ctx);
  const seen = new Set<string>();
  const sources = [...ctx.listed.slice(0, 10).map(itemToHit), ...ctx.hits].filter((h) => {
    const k = `${h.type}:${h.id}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { reply: out.reply, sources: out.proposal ? [] : sources, proposal: out.proposal, engine };
}
