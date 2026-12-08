"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Archive, Brain, FolderKanban, House, LayoutGrid, LoaderCircle, Lock, LockOpen, LogOut, Search, StickyNote, Users, Vault, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { COMPARTMENT_BY_SLUG, TYPE_LABEL } from "@/lib/compartments";
import type { SearchHit } from "@/lib/types";
import { api, useStore, type View } from "@/store";
import { fmtDate } from "./icons";

const NAV: { view: View; label: string; icon: typeof House }[] = [
  { view: "home", label: "Home", icon: House },
  { view: "vault", label: "Memory Vault", icon: Vault },
  { view: "workspaces", label: "Workspaces", icon: LayoutGrid },
  { view: "notes", label: "Notes & Ideas", icon: StickyNote },
  { view: "people", label: "People", icon: Users },
  { view: "projects", label: "Projects", icon: FolderKanban },
  { view: "archives", label: "Archives", icon: Archive },
  { view: "private", label: "Private Zone", icon: Lock },
];

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

function UniversalSearch() {
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ term: string; hits: SearchHit[] } | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await api<{ hits: SearchHit[] }>(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        setResult({ term, hits: res.hits });
      } catch (err) {
        if ((err as Error).name !== "AbortError") setResult({ term, hits: [] });
      }
    }, 220);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [term]);
  // Results stay on screen while the next query loads; a short query shows nothing.
  const hits = term.length < 2 ? null : (result?.hits ?? null);
  const busy = term.length >= 2 && result?.term !== term;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, []);

  const go = (hit: SearchHit) => {
    const s = useStore.getState();
    s.select(hit.compartment);
    s.setHighlight({ type: hit.type, id: hit.id });
    setOpen(false);
  };

  return (
    <div ref={box} className="relative">
      <label className="relative block">
        <span className="sr-only">Search your brain</span>
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              input.current?.blur();
            }
            if (e.key === "Enter" && hits?.[0]) go(hits[0]);
          }}
          placeholder="Search your brain"
          className="field !rounded-xl !py-2 !pl-8 !pr-12 !text-[13px]"
        />
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">
          {busy ? <LoaderCircle size={13} className="animate-spin text-dim" /> : q ? null : <kbd className="rounded border border-line px-1 font-mono text-[9px] text-faint">⌘K</kbd>}
        </span>
        {q && !busy ? (
          <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-faint hover:text-ink">
            <X size={13} />
          </button>
        ) : null}
      </label>
      <AnimatePresence>
        {open && hits ? (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="glass scroll-thin absolute left-0 top-[calc(100%+8px)] z-50 max-h-[60vh] w-[min(380px,calc(100vw-2rem))] overflow-y-auto !rounded-2xl p-1.5"
            role="listbox"
            aria-label="Search results"
          >
            {hits.length === 0 ? (
              <p className="px-3 py-4 text-[12.5px] text-dim">Nothing in your brain matches “{q.trim()}”.</p>
            ) : (
              hits.map((h, i) => {
                const c = COMPARTMENT_BY_SLUG[h.compartment];
                return (
                  <motion.button
                    key={`${h.type}:${h.id}`}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.025 }}
                    onClick={() => go(h)}
                    role="option"
                    aria-selected={false}
                    className="block w-full rounded-xl px-3 py-2 text-left hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c.color, boxShadow: `0 0 8px ${c.color}` }} />
                      <span className="truncate text-[13px] font-medium text-ink">{h.title}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 block pl-3.5 text-[11.5px] leading-snug text-dim">{h.snippet}</span>
                    <span className="hud mt-1 block pl-3.5 !text-[9px]">
                      {c.name} · {TYPE_LABEL[h.type].one}
                      {h.date ? ` · ${fmtDate(h.date)}` : ""}
                    </span>
                  </motion.button>
                );
              })
            )}
            <p className="border-t border-line px-3 pb-1 pt-2 text-[10.5px] leading-snug text-faint">Private Zone entries are not in this index and never appear here.</p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function Sidebar() {
  const view = useStore((s) => s.view);
  const selected = useStore((s) => s.selected);
  const openView = useStore((s) => s.openView);
  const goHome = useStore((s) => s.goHome);
  const boot = useStore((s) => s.boot);
  const vaultUnlocked = useStore((s) => s.vaultUnlocked);
  const leftOpen = useStore((s) => s.leftOpen);
  const setLeftOpen = useStore((s) => s.setLeftOpen);
  const online = useOnline();
  const total = boot ? boot.storage.items : 0;

  const signOut = async () => {
    const { supabaseBrowser } = await import("@/lib/supabase/client");
    await supabaseBrowser()?.auth.signOut();
    window.location.replace("/login");
  };

  return (
    <>
      <AnimatePresence>
        {leftOpen ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setLeftOpen(false)} className="fixed inset-0 z-30 bg-black/60 lg:hidden" />
        ) : null}
      </AnimatePresence>
      <aside
        className={`glass fixed bottom-4 left-4 top-4 z-40 flex w-[244px] flex-col p-4 transition-transform duration-300 max-lg:w-[272px] ${leftOpen ? "translate-x-0" : "max-lg:-translate-x-[120%]"}`}
        aria-label="Main navigation"
      >
        <div className="flex items-center gap-3">
          <span className="relative grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-[#7b5cff] to-[#2f7bff] shadow-[0_0_26px_-4px_#7b5cff]">
            <Brain size={20} strokeWidth={1.6} />
          </span>
          <div className="min-w-0">
            <p className="font-display text-[15px] font-semibold leading-tight tracking-tight">My AI Brain</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-dim">
              <span
                className={`h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-400" : "bg-rose-400"}`}
                style={online ? { animation: "pulse-dot 2.4s infinite" } : undefined}
              />
              {online ? "Online" : "Offline"}
            </p>
          </div>
          <button onClick={() => setLeftOpen(false)} className="ml-auto rounded-lg p-1.5 text-dim hover:bg-white/10 lg:hidden" aria-label="Close menu">
            <X size={16} />
          </button>
        </div>

        <div className="mt-4">
          <UniversalSearch />
        </div>

        <nav className="scroll-thin -mx-1 mt-4 flex-1 overflow-y-auto px-1">
          <p className="hud mb-2 px-2">Navigate</p>
          <ul className="space-y-0.5">
            {NAV.map((item) => {
              const active = item.view === "home" ? view === "home" && !selected : view === item.view;
              const Icon = item.view === "private" && vaultUnlocked ? LockOpen : item.icon;
              return (
                <li key={item.view}>
                  <button
                    onClick={() => (item.view === "home" ? goHome() : openView(item.view))}
                    aria-current={active ? "page" : undefined}
                    className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13px] transition-colors ${
                      active ? "bg-white/[0.08] text-ink" : "text-dim hover:bg-white/[0.05] hover:text-ink"
                    }`}
                  >
                    {active ? <motion.span layoutId="nav-pip" className="absolute left-0 top-2 h-[calc(100%-16px)] w-[2px] rounded-full bg-accent shadow-[0_0_10px_#8b6cff]" /> : null}
                    <Icon size={16} strokeWidth={1.6} className={`transition-[filter] group-hover:drop-shadow-[0_0_6px_rgba(139,108,255,0.9)] ${active ? "text-[#b3a2ff]" : ""}`} />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.view === "private" ? (
                      <span className={`hud !text-[8.5px] ${vaultUnlocked ? "!text-amber-300" : "!text-fuchsia-300"}`}>{vaultUnlocked ? "open" : "locked"}</span>
                    ) : item.view === "vault" && total ? (
                      <span className="font-mono text-[10px] tabular-nums text-faint">{total}</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {boot ? (
          <div className="mt-3 border-t border-line pt-3">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[0.07] font-display text-[12px] font-semibold uppercase">{boot.user.displayName.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium capitalize">{boot.user.displayName}</p>
                <p className="truncate text-[10.5px] text-faint">{boot.status.backend === "local" ? "Local brain · this machine" : boot.user.email}</p>
              </div>
              {boot.status.backend === "supabase" ? (
                <button onClick={signOut} className="rounded-lg p-1.5 text-dim hover:bg-white/10 hover:text-ink" aria-label="Sign out">
                  <LogOut size={14} />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </aside>
    </>
  );
}
