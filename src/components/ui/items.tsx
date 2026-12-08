"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Archive, ArchiveRestore, Check, ExternalLink, FileText, FolderKanban, History, Image as ImageIcon, LoaderCircle, Pencil, StickyNote, Target, Trash2, User, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { COMPARTMENT_BY_SLUG, COMPARTMENTS, TYPE_LABEL, type CompartmentSlug, type ItemType } from "@/lib/compartments";
import type { Item } from "@/lib/types";
import { api, useStore } from "@/store";
import { fmtBytes, fmtDate, relTime } from "./icons";

export const TYPE_ICON: Record<ItemType, LucideIcon> = {
  memory: History,
  note: StickyNote,
  project: FolderKanban,
  person: User,
  goal: Target,
  document: FileText,
};

export function useItems(params: { compartment?: CompartmentSlug; type?: ItemType; archived?: boolean }) {
  const version = useStore((s) => s.dataVersion);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { compartment, type, archived } = params;
  useEffect(() => {
    const ctl = new AbortController();
    const q = new URLSearchParams();
    if (compartment) q.set("compartment", compartment);
    if (type) q.set("type", type);
    if (archived) q.set("archived", "1");
    api<{ items: Item[] }>(`/api/items?${q}`, { signal: ctl.signal })
      .then((r) => {
        setItems(r.items);
        setError(null);
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => ctl.abort();
  }, [compartment, type, archived, version]);
  return { items, error };
}

const toDateInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
// Noon local time, so the calendar day survives any timezone conversion.
const fromDateInput = (v: string) => (v ? new Date(`${v}T12:00:00`).toISOString() : null);

const DATE_LABEL: Partial<Record<ItemType, string>> = { memory: "When it happened", project: "Due", goal: "Target date", person: "Last contact" };
const BODY_LABEL: Record<ItemType, string> = { memory: "What happened", note: "Note", project: "Description", person: "What you know about them", goal: "Why it matters", document: "Description" };
const STATUSES = ["planned", "active", "paused", "done"] as const;

export function ItemForm({ compartment, types, initial, onDone, autoFocus = true }: { compartment?: CompartmentSlug; types?: ItemType[]; initial?: Item; onDone: () => void; autoFocus?: boolean }) {
  const touch = useStore((s) => s.touch);
  const notify = useStore((s) => s.notify);
  const editing = Boolean(initial);
  const choices = (types || ["memory", "note", "project", "person", "goal"]).filter((t) => t !== "document") as ItemType[];
  const [type, setType] = useState<ItemType>(initial?.type ?? choices[0]);
  const [slug, setSlug] = useState<CompartmentSlug>(initial?.compartment ?? compartment ?? (type === "person" ? "people" : type === "goal" ? "goals" : "ideas"));
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [date, setDate] = useState(toDateInput(initial?.date));
  const [status, setStatus] = useState<(typeof STATUSES)[number]>(initial?.status ?? "active");
  const [progress, setProgress] = useState(initial?.progress ?? 0);
  const meta = (initial?.meta ?? {}) as Record<string, string | undefined>;
  const [horizon, setHorizon] = useState(meta.horizon ?? "short");
  const [relationship, setRelationship] = useState(meta.relationship ?? "");
  const [company, setCompany] = useState(meta.company ?? "");
  const [role, setRole] = useState(meta.role ?? "");
  const [email, setEmail] = useState(meta.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const def = COMPARTMENT_BY_SLUG[slug];
  const isDoc = type === "document";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError(type === "person" ? "Add a name." : "Add a title.");
    setBusy(true);
    setError(null);
    const payload = {
      type,
      compartment: slug,
      title,
      body,
      category: category || null,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      date: fromDateInput(date),
      status: type === "project" || type === "goal" ? status : undefined,
      progress: type === "project" || type === "goal" ? (status === "done" ? 100 : progress) : undefined,
      meta: type === "goal" ? { horizon } : type === "person" ? { relationship, company, role, email } : {},
    };
    try {
      if (initial) await api(`/api/items/${initial.type}/${initial.id}`, { method: "PATCH", json: payload });
      else await api("/api/items", { method: "POST", json: payload });
      touch();
      notify(initial ? "Saved." : `Added to ${def.name}.`);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-line bg-black/30 p-4" aria-label={editing ? "Edit item" : "Add item"}>
      {!editing && choices.length > 1 ? (
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Type">
          {choices.map((t) => {
            const Icon = TYPE_ICON[t];
            return (
              <button key={t} type="button" role="radio" aria-checked={t === type} onClick={() => setType(t)} className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] transition-colors ${t === type ? "border-accent bg-accent/20 text-ink" : "border-line text-dim hover:text-ink"}`}>
                <Icon size={12} /> {TYPE_LABEL[t].one}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="hud mb-1 block">{type === "person" ? "Name" : type === "document" ? "File name" : "Title"}</span>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={autoFocus} maxLength={200} />
        </label>
        <label className="block sm:col-span-2">
          <span className="hud mb-1 block">{BODY_LABEL[type]}</span>
          <textarea className="field min-h-[84px] resize-y leading-relaxed" value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        {type === "person" ? (
          <>
            <label className="block">
              <span className="hud mb-1 block">Relationship</span>
              <input className="field" value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder="Friend, investor, mentor…" />
            </label>
            <label className="block">
              <span className="hud mb-1 block">Company</span>
              <input className="field" value={company} onChange={(e) => setCompany(e.target.value)} />
            </label>
            <label className="block">
              <span className="hud mb-1 block">Role</span>
              <input className="field" value={role} onChange={(e) => setRole(e.target.value)} />
            </label>
            <label className="block">
              <span className="hud mb-1 block">Email</span>
              <input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
          </>
        ) : null}
        {type === "project" || type === "goal" ? (
          <>
            <label className="block">
              <span className="hud mb-1 block">Status</span>
              <select className="field capitalize" value={status} onChange={(e) => setStatus(e.target.value as (typeof STATUSES)[number])}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="hud mb-1 flex justify-between">
                Progress <span className="text-ink">{status === "done" ? 100 : progress}%</span>
              </span>
              <input type="range" min={0} max={100} step={5} value={status === "done" ? 100 : progress} disabled={status === "done"} onChange={(e) => setProgress(Number(e.target.value))} className="mt-2 w-full accent-[#8b6cff]" />
            </label>
          </>
        ) : null}
        {type === "goal" ? (
          <label className="block">
            <span className="hud mb-1 block">Horizon</span>
            <select className="field" value={horizon} onChange={(e) => setHorizon(e.target.value)}>
              <option value="short">Short-term</option>
              <option value="long">Long-term</option>
            </select>
          </label>
        ) : null}
        {DATE_LABEL[type] ? (
          <label className="block">
            <span className="hud mb-1 block">{DATE_LABEL[type]}</span>
            <input type="date" className="field [color-scheme:dark]" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        ) : null}
        {!compartment || editing ? (
          <label className="block">
            <span className="hud mb-1 block">Compartment</span>
            <select className="field" value={slug} onChange={(e) => { setSlug(e.target.value as CompartmentSlug); setCategory(""); }}>
              {COMPARTMENTS.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="block">
          <span className="hud mb-1 block">Category</span>
          <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">None</option>
            {def.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="hud mb-1 block">Tags</span>
          <input className="field" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="comma, separated" />
        </label>
      </div>
      {error ? <p role="alert" className="text-[12.5px] text-rose-300">{error}</p> : null}
      <div className="flex items-center justify-end gap-2">
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
          {editing ? "Save changes" : isDoc ? "Save" : `Save ${TYPE_LABEL[type].one.toLowerCase()}`}
        </button>
      </div>
    </form>
  );
}

function ProgressRing({ value, color, size = 40 }: { value: number; color: string; size?: number }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="shrink-0" role="img" aria-label={`${value}% complete`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={3} />
      <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value / 100) }} transition={{ duration: 0.9, ease: "easeOut" }} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="fill-ink font-mono text-[9.5px]">
        {value}
      </text>
    </svg>
  );
}

const EXTRACTION: Record<string, string> = {
  pdf: "Text extracted from the PDF and indexed.",
  text: "Text indexed.",
  vision: "Described by the vision model; the description is indexed.",
  none: "Stored. Its contents are not indexed; add a description to make it findable.",
  failed: "Stored, but the text could not be extracted.",
};

export function ItemCard({ item, showCompartment = false }: { item: Item; showCompartment?: boolean }) {
  const touch = useStore((s) => s.touch);
  const notify = useStore((s) => s.notify);
  const highlighted = useStore((s) => s.highlight?.id === item.id && s.highlight.type === item.type);
  const setHighlight = useStore((s) => s.setHighlight);
  const [editing, setEditing] = useState(false);
  const [expandedByUser, setExpanded] = useState(false);
  const expanded = expandedByUser || highlighted;
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const def = COMPARTMENT_BY_SLUG[item.compartment];
  const Icon = item.type === "document" && item.meta.kind === "image" ? ImageIcon : TYPE_ICON[item.type];
  const meta = item.meta as Record<string, string | number | undefined>;

  useEffect(() => {
    if (!highlighted) return;
    ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = setTimeout(() => setHighlight(null), 2600);
    return () => clearTimeout(t);
  }, [highlighted, setHighlight]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      touch();
      notify(done);
    } catch (err) {
      notify((err as Error).message, "error");
    }
  };
  const patch = (json: unknown, done: string) => act(() => api(`/api/items/${item.type}/${item.id}`, { method: "PATCH", json }), done);

  if (editing) return <ItemForm initial={item} onDone={() => setEditing(false)} />;

  const long = item.body.length > 190;
  const tracked = item.type === "project" || item.type === "goal";
  return (
    <motion.article
      ref={ref}
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, boxShadow: highlighted ? `0 0 0 1px ${def.color}, 0 0 34px -6px ${def.color}` : "0 0 0 0 rgba(0,0,0,0)" }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.28 }}
      className="group relative overflow-hidden rounded-2xl border border-line bg-white/[0.035] p-3.5 pl-4 transition-colors hover:bg-white/[0.06]"
    >
      <span className="absolute inset-y-3 left-0 w-[2px] rounded-full" style={{ background: def.color, boxShadow: `0 0 10px ${def.color}` }} />
      <div className="flex items-start gap-3">
        {tracked ? (
          <ProgressRing value={item.progress ?? 0} color={item.status === "done" ? "#34d399" : def.color} />
        ) : item.type === "person" ? (
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full font-display text-[14px] font-semibold" style={{ background: `${def.color}26`, color: def.color }}>
            {item.title.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
          </span>
        ) : (
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ background: `${def.color}1f`, color: def.color }}>
            <Icon size={14} strokeWidth={1.7} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <h3 className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">{item.title}</h3>
            <div className="flex shrink-0 gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
              {item.type !== "document" || true ? (
                <button onClick={() => setEditing(true)} className="rounded-md p-1.5 text-dim hover:bg-white/10 hover:text-ink" aria-label={`Edit ${item.title}`}>
                  <Pencil size={13} />
                </button>
              ) : null}
              <button onClick={() => patch({ archived: !item.archived }, item.archived ? "Restored." : "Archived.")} className="rounded-md p-1.5 text-dim hover:bg-white/10 hover:text-ink" aria-label={item.archived ? `Restore ${item.title}` : `Archive ${item.title}`}>
                {item.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
              </button>
              <button
                onClick={() => (confirm ? act(() => api(`/api/items/${item.type}/${item.id}`, { method: "DELETE" }), "Deleted.") : setConfirm(true))}
                onBlur={() => setConfirm(false)}
                className={`rounded-md p-1.5 hover:bg-rose-500/20 ${confirm ? "bg-rose-500/20 text-rose-300" : "text-dim hover:text-rose-300"}`}
                aria-label={confirm ? `Confirm delete ${item.title}` : `Delete ${item.title}`}
              >
                {confirm ? <span className="px-1 text-[11px] font-medium">Delete?</span> : <Trash2 size={13} />}
              </button>
            </div>
          </div>
          {item.type === "person" && (meta.role || meta.company || meta.relationship) ? (
            <p className="mt-0.5 text-[12px] text-dim">
              {[meta.role, meta.company].filter(Boolean).join(" · ")}
              {meta.relationship ? <span className="ml-2 rounded-full border px-1.5 py-px text-[10px]" style={{ borderColor: `${def.color}66`, color: def.color }}>{meta.relationship}</span> : null}
            </p>
          ) : null}
          {tracked ? (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] capitalize text-dim">
              <span className={item.status === "done" ? "text-emerald-300" : ""}>{item.status}</span>
              {item.type === "goal" ? <span>· {meta.horizon === "long" ? "Long-term" : "Short-term"}</span> : null}
              {item.date ? <span className="normal-case">· {item.status === "done" ? "" : "due "}{fmtDate(item.date)}</span> : null}
              {item.status !== "done" ? (
                <button onClick={() => patch({ status: "done", progress: 100 }, "Marked done.")} className="normal-case text-[#b3a2ff] underline-offset-2 hover:underline">
                  Mark done
                </button>
              ) : null}
            </p>
          ) : null}
          {item.body ? (
            <p className={`mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-[#c3c7e6] [overflow-wrap:anywhere] ${expanded || !long ? "" : "line-clamp-3"}`}>{item.body}</p>
          ) : null}
          {long ? (
            <button onClick={() => setExpanded((v) => !v)} className="mt-1 text-[11.5px] text-[#b3a2ff] hover:underline" aria-expanded={expanded}>
              {expanded ? "Show less" : "Show more"}
            </button>
          ) : null}
          {item.type === "document" ? (
            <div className="mt-2 text-[11.5px] leading-snug text-dim">
              <p>
                {fmtBytes(Number(meta.sizeBytes) || 0)} · {EXTRACTION[String(meta.extraction)] || ""}
              </p>
              {meta.excerpt && expanded ? <p className="mt-1.5 rounded-lg bg-black/30 p-2 font-mono text-[11px] text-faint">{String(meta.excerpt)}…</p> : null}
              <span className="mt-1.5 flex gap-3">
                <a href={`/api/documents/${item.id}/file`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#b3a2ff] hover:underline">
                  <ExternalLink size={11} /> Open file
                </a>
                {meta.excerpt ? (
                  <button onClick={() => setExpanded((v) => !v)} className="text-[#b3a2ff] hover:underline">
                    {expanded ? "Hide extracted text" : "Preview extracted text"}
                  </button>
                ) : null}
              </span>
            </div>
          ) : null}
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-faint">
            {showCompartment ? <span style={{ color: def.color }}>{def.name}</span> : null}
            <span>{TYPE_LABEL[item.type].one}</span>
            {!tracked && item.date ? <span title={fmtDate(item.date)}>· {item.type === "person" ? "last contact " : ""}{relTime(item.date)}</span> : null}
            {item.category ? <span>· {item.category}</span> : null}
            {item.tags.map((t) => (
              <span key={t} className="rounded-full bg-white/[0.06] px-1.5 py-px">
                #{t}
              </span>
            ))}
            {item.source === "sample" ? <span className="rounded-full border border-line px-1.5 py-px">sample</span> : null}
            {item.source === "assistant" ? <span className="rounded-full border border-line px-1.5 py-px">via assistant</span> : null}
          </p>
        </div>
      </div>
    </motion.article>
  );
}

export function ItemList({ items, showCompartment, timeline, empty }: { items: Item[]; showCompartment?: boolean; timeline?: boolean; empty: string }) {
  if (items.length === 0) return <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-[13px] text-dim">{empty}</p>;
  if (!timeline) {
    return (
      <div className="grid gap-2.5 xl:grid-cols-2">
        <AnimatePresence mode="popLayout" initial={false}>
          {items.map((i) => (
            <ItemCard key={`${i.type}:${i.id}`} item={i} showCompartment={showCompartment} />
          ))}
        </AnimatePresence>
      </div>
    );
  }
  const groups: { label: string; items: Item[] }[] = [];
  for (const i of items) {
    const label = fmtDate(i.date ?? i.createdAt, { month: "long", year: "numeric" });
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(i);
    else groups.push({ label, items: [i] });
  }
  return (
    <div className="relative space-y-5 pl-5">
      <span className="absolute bottom-2 left-[5px] top-2 w-px bg-gradient-to-b from-accent/70 via-line to-transparent" aria-hidden />
      {groups.map((g) => (
        <section key={g.label}>
          <h3 className="hud relative mb-2">
            <span className="absolute -left-[19px] top-1/2 h-[9px] w-[9px] -translate-y-1/2 rounded-full border border-accent bg-void shadow-[0_0_10px_#8b6cff]" aria-hidden />
            {g.label}
          </h3>
          <div className="space-y-2.5">
            <AnimatePresence mode="popLayout" initial={false}>
              {g.items.map((i) => (
                <ItemCard key={`${i.type}:${i.id}`} item={i} showCompartment={showCompartment} />
              ))}
            </AnimatePresence>
          </div>
        </section>
      ))}
    </div>
  );
}

export { ProgressRing };
