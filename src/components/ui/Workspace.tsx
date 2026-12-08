"use client";
import { AnimatePresence, motion } from "framer-motion";
import { LoaderCircle, Plus, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { COMPARTMENT_BY_SLUG, COMPARTMENTS, PRIVATE_REGION, TYPE_LABEL, type CompartmentSlug, type ItemType } from "@/lib/compartments";
import type { Item } from "@/lib/types";
import { useStore, type View } from "@/store";
import { CompartmentIcon, relTime } from "./icons";
import { ItemForm, ItemList, ProgressRing, TYPE_ICON, useItems } from "./items";

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
const within = (i: Item, days: number) => Date.now() - new Date(i.date ?? i.createdAt).getTime() < days * 86_400_000;

/** Three headline numbers per compartment, each computed from that compartment's rows. */
function stats(slug: CompartmentSlug, items: Item[]): [string, string][] {
  const of = (t: ItemType) => items.filter((i) => i.type === t);
  const cat = (c: string) => items.filter((i) => i.category === c).length;
  const latest = items.length ? relTime(items[0].date ?? items[0].createdAt) : "—";
  switch (slug) {
    case "memories":
      return [["Memories", String(of("memory").length)], ["This year", String(items.filter((i) => within(i, 365)).length)], ["Most recent", latest]];
    case "work":
      return [["Active projects", String(of("project").filter((p) => p.status === "active").length)], ["Meetings logged", String(cat("Meetings"))], ["Notes & docs", String(of("note").length + of("document").length)]];
    case "goals": {
      const goals = of("goal");
      return [["Active", String(goals.filter((g) => g.status === "active").length)], ["Achieved", String(goals.filter((g) => g.status === "done").length)], ["Average progress", `${avg(goals.filter((g) => g.status !== "done").map((g) => g.progress ?? 0))}%`]];
    }
    case "people": {
      const people = of("person");
      return [["People", String(people.length)], ["In touch this month", String(people.filter((p) => p.date && within(p, 31)).length)], ["Investors & founders", String(cat("Investors") + cat("Founders"))]];
    }
    case "ideas":
      return [["Ideas", String(items.length)], ["Startup ideas", String(cat("Startup ideas"))], ["Newest", latest]];
    case "travel":
      return [["Trips logged", String(of("memory").length)], ["Itineraries", String(cat("Itineraries"))], ["Places to visit", String(cat("Places to visit"))]];
    case "personal":
      return [["Entries", String(items.length)], ["Journal", String(cat("Journal"))], ["Last written", latest]];
    case "health":
      return [["Logs", String(of("memory").length)], ["Last 7 days", String(items.filter((i) => within(i, 7)).length)], ["Last entry", latest]];
    case "learning":
      return [["Notes", String(of("note").length)], ["Books & courses", String(cat("Books") + cat("Courses"))], ["Skills in progress", String(of("project").filter((p) => p.status === "active").length)]];
  }
}

function UploadButton({ compartment }: { compartment: CompartmentSlug }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const touch = useStore((s) => s.touch);
  const notify = useStore((s) => s.notify);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    let ok = 0;
    for (const file of Array.from(files)) {
      const form = new FormData();
      form.set("file", file);
      form.set("compartment", compartment);
      try {
        const res = await fetch("/api/documents", { method: "POST", body: form });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
        ok++;
      } catch (err) {
        notify(`${file.name}: ${(err as Error).message}`, "error");
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    if (ok) {
      touch();
      notify(ok === 1 ? "Document added and indexed." : `${ok} documents added.`);
    }
  };
  return (
    <>
      <input ref={input} type="file" multiple hidden accept="application/pdf,image/*,text/*,.md,.csv,.json" onChange={(e) => upload(e.target.files)} aria-label="Upload documents" />
      <button className="btn" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Upload size={14} />}
        Upload
      </button>
    </>
  );
}

export function Workspace({ slug }: { slug: CompartmentSlug }) {
  const def = COMPARTMENT_BY_SLUG[slug];
  const { items, error } = useItems({ compartment: slug });
  const [type, setType] = useState<ItemType | "all">("all");
  const [category, setCategory] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const highlight = useStore((s) => s.highlight);

  const shown = useMemo(() => {
    let list = items || [];
    // A search result must not be hidden behind an active filter.
    if (highlight && list.some((i) => i.id === highlight.id)) return list;
    if (type !== "all") list = list.filter((i) => i.type === type);
    if (category) list = list.filter((i) => i.category === category);
    return list;
  }, [items, type, category, highlight]);

  const present = useMemo(() => def.types.filter((t) => items?.some((i) => i.type === t)), [def.types, items]);
  const goals = shown.filter((i) => i.type === "goal");
  const rest = shown.filter((i) => i.type !== "goal");

  return (
    <div className="space-y-4">
      <header className="flex items-start gap-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border" style={{ borderColor: `${def.color}66`, background: `radial-gradient(circle at 30% 20%, ${def.color}55, ${def.color}11)`, color: "#fff", boxShadow: `0 0 34px -8px ${def.color}` }}>
          <CompartmentIcon name={def.icon} size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="hud" style={{ color: def.color }}>
            Compartment
          </p>
          <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight">{def.name}</h1>
          <p className="mt-0.5 text-[13px] text-dim">{def.tagline}</p>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-2">
        {(items ? stats(slug, items) : [["", ""], ["", ""], ["", ""]]).map(([label, value], i) => (
          <div key={i} className="rounded-2xl border border-line bg-white/[0.03] px-3 py-2.5">
            <p className="font-display text-[20px] font-semibold tabular-nums leading-tight" style={{ color: def.color }}>
              {value || " "}
            </p>
            <p className="mt-0.5 text-[10.5px] leading-tight text-dim">{label}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter by type">
          {(["all", ...present] as const).map((t) => (
            <button key={t} role="tab" aria-selected={type === t} onClick={() => setType(t)} className={`rounded-full px-3 py-1 text-[12px] transition-colors ${type === t ? "bg-white/[0.12] text-ink" : "text-dim hover:text-ink"}`}>
              {t === "all" ? "All" : TYPE_LABEL[t].many}
            </button>
          ))}
        </div>
        <span className="ml-auto flex gap-2">
          <UploadButton compartment={slug} />
          <button className="btn btn-primary" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            <Plus size={14} /> Add
          </button>
        </span>
      </div>

      <div className="scroll-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Filter by category">
        {def.categories.map((c) => {
          const n = items?.filter((i) => i.category === c).length ?? 0;
          const on = category === c;
          return (
            <button key={c} onClick={() => setCategory(on ? null : c)} aria-pressed={on} className="shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] transition-colors" style={{ borderColor: on ? def.color : "rgba(150,160,255,0.14)", background: on ? `${def.color}22` : "transparent", color: on ? "#fff" : "#9aa0c8" }}>
              {c} <span className="font-mono text-[10px] opacity-70">{n}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence initial={false}>
        {adding ? (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <ItemForm compartment={slug} types={[def.defaultType, ...def.types.filter((t) => t !== def.defaultType)]} onDone={() => setAdding(false)} />
          </motion.div>
        ) : null}
      </AnimatePresence>

      {error ? <p role="alert" className="text-[13px] text-rose-300">{error}</p> : null}
      {!items && !error ? (
        <p className="flex items-center gap-2 py-8 text-[13px] text-dim">
          <LoaderCircle size={14} className="animate-spin" /> Loading {def.name.toLowerCase()}…
        </p>
      ) : null}

      {items && def.layout === "goals" && goals.length ? (
        <div className="space-y-4">
          {([["short", "Short-term"], ["long", "Long-term"]] as const).map(([h, label]) => {
            const list = goals.filter((g) => (g.meta.horizon === "long" ? "long" : "short") === h);
            if (!list.length) return null;
            return (
              <section key={h}>
                <h2 className="hud mb-2 flex items-center gap-2">
                  {label}
                  <span className="h-px flex-1 bg-line" />
                  <ProgressRing size={30} value={avg(list.map((g) => g.progress ?? 0))} color={def.color} />
                </h2>
                <ItemList items={list} empty="" />
              </section>
            );
          })}
          {rest.length ? (
            <section>
              <h2 className="hud mb-2">Notes & plans</h2>
              <ItemList items={rest} empty="" />
            </section>
          ) : null}
        </div>
      ) : items ? (
        <ItemList items={shown} timeline={def.layout === "timeline"} empty={items.length ? "Nothing matches these filters." : `Nothing in ${def.name} yet. Add something, upload a document, or tell the assistant to remember it.`} />
      ) : null}
    </div>
  );
}

function ViewHeader({ title, subtitle, eyebrow, action }: { title: string; subtitle: string; eyebrow: string; action?: React.ReactNode }) {
  return (
    <header className="flex items-end gap-3">
      <div className="min-w-0 flex-1">
        <p className="hud text-[#b3a2ff]">{eyebrow}</p>
        <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
        <p className="mt-0.5 text-[13px] text-dim">{subtitle}</p>
      </div>
      {action}
    </header>
  );
}

const LISTS: Record<"vault" | "notes" | "people" | "projects" | "archives", { title: string; eyebrow: string; subtitle: string; type?: ItemType; archived?: boolean; timeline?: boolean; add?: ItemType[]; empty: string }> = {
  vault: { title: "Memory Vault", eyebrow: "Everything, in order", subtitle: "Every general item in your brain on one timeline. Private Zone entries are not here.", timeline: true, add: ["memory", "note", "project", "person", "goal"], empty: "Your vault is empty." },
  notes: { title: "Notes & Ideas", eyebrow: "Across all compartments", subtitle: "Every note you have written, wherever it is filed.", type: "note", add: ["note"], empty: "No notes yet." },
  people: { title: "People", eyebrow: "Your network", subtitle: "Friends, family, investors, founders and everyone else you keep track of.", type: "person", add: ["person"], empty: "No people yet." },
  projects: { title: "Projects", eyebrow: "In motion", subtitle: "Everything you are building, with status and progress.", type: "project", add: ["project"], empty: "No projects yet." },
  archives: { title: "Archives", eyebrow: "Out of the way", subtitle: "Archived items are kept but removed from search and from the assistant. Restore or delete them here.", archived: true, empty: "Nothing is archived." },
};

export function ListView({ view }: { view: keyof typeof LISTS }) {
  const cfg = LISTS[view];
  const { items, error } = useItems({ type: cfg.type, archived: cfg.archived });
  const [filter, setFilter] = useState<CompartmentSlug | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = (items || []).filter((i) => !filter || i.compartment === filter);
  const used = COMPARTMENTS.filter((c) => items?.some((i) => i.compartment === c.slug));
  return (
    <div className="space-y-4">
      <ViewHeader
        title={cfg.title}
        eyebrow={cfg.eyebrow}
        subtitle={cfg.subtitle}
        action={
          cfg.add ? (
            <button className="btn btn-primary" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
              <Plus size={14} /> Add
            </button>
          ) : null
        }
      />
      <AnimatePresence initial={false}>
        {adding && cfg.add ? (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <ItemForm types={cfg.add} onDone={() => setAdding(false)} />
          </motion.div>
        ) : null}
      </AnimatePresence>
      {used.length > 1 ? (
        <div className="scroll-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Filter by compartment">
          <button onClick={() => setFilter(null)} aria-pressed={!filter} className={`shrink-0 rounded-full px-3 py-1 text-[12px] ${!filter ? "bg-white/[0.12] text-ink" : "text-dim hover:text-ink"}`}>
            All <span className="font-mono text-[10px] opacity-70">{items?.length ?? 0}</span>
          </button>
          {used.map((c) => (
            <button key={c.slug} onClick={() => setFilter(filter === c.slug ? null : c.slug)} aria-pressed={filter === c.slug} className="flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px]" style={{ borderColor: filter === c.slug ? c.color : "rgba(150,160,255,0.14)", background: filter === c.slug ? `${c.color}22` : "transparent", color: filter === c.slug ? "#fff" : "#9aa0c8" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />
              {c.name}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <p role="alert" className="text-[13px] text-rose-300">{error}</p> : null}
      {!items && !error ? (
        <p className="flex items-center gap-2 py-8 text-[13px] text-dim">
          <LoaderCircle size={14} className="animate-spin" /> Loading…
        </p>
      ) : null}
      {items ? <ItemList items={shown} showCompartment timeline={cfg.timeline} empty={cfg.empty} /> : null}
    </div>
  );
}

export function WorkspacesView() {
  const counts = useStore((s) => s.boot?.counts);
  const select = useStore((s) => s.select);
  const openView = useStore((s) => s.openView);
  const setHover = useStore((s) => s.setHover);
  const vaultUnlocked = useStore((s) => s.vaultUnlocked);
  return (
    <div className="space-y-4">
      <ViewHeader title="Workspaces" eyebrow="Nine compartments, one vault" subtitle="Each compartment is a region of the brain. Open one to work inside it." />
      <div className="grid gap-2.5 sm:grid-cols-2">
        {COMPARTMENTS.map((c, i) => {
          const per = counts?.[c.slug] || {};
          const total = Object.values(per).reduce((a, b) => a + (b || 0), 0);
          return (
            <motion.button
              key={c.slug}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.035 }}
              whileHover={{ y: -2 }}
              onClick={() => select(c.slug)}
              onPointerEnter={() => setHover(c.slug)}
              onPointerLeave={() => setHover(null)}
              className="group relative overflow-hidden rounded-2xl border border-line bg-white/[0.035] p-4 text-left transition-colors hover:bg-white/[0.07]"
            >
              <span className="absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-30 blur-2xl transition-opacity group-hover:opacity-70" style={{ background: c.color }} aria-hidden />
              <span className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `${c.color}26`, color: c.color }}>
                  <CompartmentIcon name={c.icon} size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[16px] font-semibold">{c.name}</span>
                  <span className="block truncate text-[11.5px] text-dim">{c.tagline}</span>
                </span>
                <span className="font-mono text-[18px] tabular-nums" style={{ color: c.color }}>
                  {total}
                </span>
              </span>
              <span className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-faint">
                {(Object.entries(per) as [ItemType, number][]).map(([t, n]) => {
                  const Icon = TYPE_ICON[t];
                  return (
                    <span key={t} className="inline-flex items-center gap-1">
                      <Icon size={10} /> {n} {(n === 1 ? TYPE_LABEL[t].one : TYPE_LABEL[t].many).toLowerCase()}
                    </span>
                  );
                })}
                {total === 0 ? <span>Empty</span> : null}
              </span>
            </motion.button>
          );
        })}
        <motion.button
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.33 }}
          onClick={() => openView("private" as View)}
          onPointerEnter={() => setHover("private")}
          onPointerLeave={() => setHover(null)}
          className="relative overflow-hidden rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/[0.07] p-4 text-left hover:bg-fuchsia-500/[0.12] sm:col-span-2"
        >
          <span className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-fuchsia-400/20 text-fuchsia-200">
              <CompartmentIcon name="lock" size={18} />
            </span>
            <span className="flex-1">
              <span className="block font-display text-[16px] font-semibold">{PRIVATE_REGION.name}</span>
              <span className="block text-[11.5px] text-dim">Encrypted in your browser. Never searched, never shown to the assistant.</span>
            </span>
            <span className="hud !text-fuchsia-200">{vaultUnlocked ? "Unlocked" : "Locked"}</span>
          </span>
        </motion.button>
      </div>
    </div>
  );
}
