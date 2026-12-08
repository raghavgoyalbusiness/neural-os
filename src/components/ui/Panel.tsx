"use client";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { ArrowLeft, X } from "lucide-react";
import { useEffect } from "react";
import { COMPARTMENT_BY_SLUG, PRIVATE_REGION } from "@/lib/compartments";
import { useStore } from "@/store";
import { PrivateZone } from "./PrivateZone";
import { ListView, Workspace, WorkspacesView } from "./Workspace";

const VIEW_TITLE = { vault: "Memory Vault", workspaces: "Workspaces", notes: "Notes & Ideas", people: "People", projects: "Projects", archives: "Archives", private: "Private Zone" } as const;

/** The holographic panel a compartment or a sidebar view expands into. */
export function Panel() {
  const selected = useStore((s) => s.selected);
  const view = useStore((s) => s.view);
  const goHome = useStore((s) => s.goHome);
  const drag = useDragControls();
  const key = selected ?? (view !== "home" ? view : null);
  const color = selected ? COMPARTMENT_BY_SLUG[selected].color : view === "private" ? PRIVATE_REGION.color : "#8b6cff";
  const title = selected ? COMPARTMENT_BY_SLUG[selected].name : view !== "home" ? VIEW_TITLE[view] : "";

  useEffect(() => {
    if (!key) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const el = e.target as HTMLElement | null;
      // In a field inside the panel, Esc first leaves the field; anywhere else it closes the panel.
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.closest("[data-panel]")) return el.blur();
      goHome();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [key, goHome]);

  return (
    <AnimatePresence mode="wait">
      {key ? (
        <motion.section
          key={key}
          role="region"
          data-panel
          aria-label={title}
          initial={{ opacity: 0, scale: 0.94, x: 36, filter: "blur(10px)" }}
          animate={{ opacity: 1, scale: 1, x: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.97, x: 24, filter: "blur(6px)", transition: { duration: 0.18 } }}
          transition={{ type: "spring", stiffness: 260, damping: 28, mass: 0.9 }}
          drag="y"
          dragControls={drag}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.6 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 110 || info.velocity.y > 700) goHome();
          }}
          style={{ transformOrigin: "20% 40%", ["--panel" as string]: color }}
          className="glass fixed z-[25] flex flex-col overflow-hidden max-lg:inset-x-0 max-lg:bottom-0 max-lg:h-[62dvh] max-lg:!rounded-b-none lg:bottom-4 lg:right-4 lg:top-4 lg:w-[min(600px,44vw)]"
        >
          {/* Compartment-coloured light along the top edge, with a scan that plays once on open. */}
          <span aria-hidden className="pointer-events-none absolute inset-x-6 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${color}, transparent)`, boxShadow: `0 0 18px 1px ${color}` }} />
          <motion.span aria-hidden initial={{ top: "0%", opacity: 0.55 }} animate={{ top: "100%", opacity: 0 }} transition={{ duration: 0.9, ease: "easeOut" }} className="pointer-events-none absolute inset-x-0 z-10 h-16" style={{ background: `linear-gradient(180deg, transparent, ${color}22, transparent)` }} />
          <span aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-25 blur-3xl" style={{ background: color }} />

          <div
            onPointerDown={(e) => {
              if (window.innerWidth < 1024) drag.start(e);
            }}
            className="relative flex shrink-0 touch-none items-center gap-2 px-3 pb-1 pt-3 max-lg:cursor-grab lg:px-4"
          >
            <span aria-hidden className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-white/25 lg:hidden" />
            <button onClick={goHome} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] text-dim hover:bg-white/10 hover:text-ink">
              <ArrowLeft size={14} /> Back to brain
            </button>
            <span className="hud ml-auto max-lg:hidden">Esc</span>
            <button onClick={goHome} className="rounded-lg p-1.5 text-dim hover:bg-white/10 hover:text-ink max-lg:ml-auto" aria-label="Close">
              <X size={16} />
            </button>
          </div>
          <div className="scroll-thin relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2 lg:px-6">
            {selected ? <Workspace slug={selected} /> : view === "private" ? <PrivateZone /> : view === "workspaces" ? <WorkspacesView /> : view !== "home" ? <ListView view={view} /> : null}
          </div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
