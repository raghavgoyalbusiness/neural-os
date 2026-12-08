"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleAlert, Cpu, Database, EyeOff, FlaskConical, LayoutDashboard, LoaderCircle, Menu, MousePointerClick, RotateCw, X, ZoomIn } from "lucide-react";
import { useEffect, useState } from "react";
import { api, useStore } from "@/store";

function Chip({ icon, children, title, onClick, tone }: { icon: React.ReactNode; children: React.ReactNode; title?: string; onClick?: () => void; tone?: string }) {
  const cls = "flex h-7 items-center gap-1.5 rounded-full border border-line bg-black/40 px-2.5 text-[11px] text-dim backdrop-blur-md whitespace-nowrap";
  const style = tone ? { borderColor: `${tone}55`, color: "#e9ebff" } : undefined;
  return onClick ? (
    <button className={`${cls} hover:border-white/30 hover:text-ink`} style={style} title={title} onClick={onClick}>
      {icon}
      {children}
    </button>
  ) : (
    <span className={cls} style={style} title={title}>
      {icon}
      {children}
    </span>
  );
}

function SampleChip() {
  const count = useStore((s) => s.boot?.sampleItems ?? 0);
  const touch = useStore((s) => s.touch);
  const notify = useStore((s) => s.notify);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!count) return null;
  const clear = async () => {
    setBusy(true);
    try {
      const res = await api<{ removed: number }>("/api/sample-data", { method: "DELETE" });
      notify(`Removed ${res.removed} sample items. Your own items were kept.`);
      touch();
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };
  return (
    <span className="flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300/30 bg-black/40 pl-2.5 pr-1 text-[11px] text-amber-100 backdrop-blur-md" title="These items are fictional examples so the brain is not empty on first run.">
      <FlaskConical size={12} /> {count} sample items
      {confirm ? (
        <>
          <button onClick={clear} disabled={busy} className="rounded-full bg-amber-300/20 px-2 py-0.5 hover:bg-amber-300/30">
            {busy ? <LoaderCircle size={11} className="animate-spin" /> : "Remove"}
          </button>
          <button onClick={() => setConfirm(false)} className="rounded-full p-1 hover:bg-white/10" aria-label="Keep sample data">
            <X size={11} />
          </button>
        </>
      ) : (
        <button onClick={() => setConfirm(true)} className="rounded-full px-2 py-0.5 text-amber-200/80 hover:bg-white/10 hover:text-amber-100">
          Clear
        </button>
      )}
    </span>
  );
}

export function TopBar() {
  const status = useStore((s) => s.boot?.status);
  const panelOpen = useStore((s) => Boolean(s.selected) || s.view !== "home");
  const openView = useStore((s) => s.openView);
  const setLeftOpen = useStore((s) => s.setLeftOpen);
  const setRightOpen = useStore((s) => s.setRightOpen);
  return (
    <header
      className={`pointer-events-none fixed left-4 right-4 top-4 z-20 flex items-start gap-3 transition-[right] duration-500 lg:left-[292px] ${panelOpen ? "lg:right-[calc(min(600px,44vw)+32px)]" : "lg:right-[316px]"}`}
    >
      <button onClick={() => setLeftOpen(true)} className="glass pointer-events-auto grid h-10 w-10 shrink-0 place-items-center !rounded-xl lg:hidden" aria-label="Open navigation">
        <Menu size={18} />
      </button>
      <div className="min-w-0 max-lg:flex-1 max-lg:pt-1 max-lg:text-center">
        <p className="whitespace-nowrap font-display text-[19px] font-semibold leading-none tracking-[0.32em] text-white [text-shadow:0_0_24px_rgba(139,108,255,0.8)] max-lg:text-[15px]">NEURAL OS</p>
        <p className="hud mt-1.5 whitespace-nowrap !text-[9px] max-lg:hidden">Personal AI brain · v1</p>
      </div>
      <div className={`pointer-events-auto ml-auto flex flex-wrap justify-end gap-1.5 max-lg:hidden ${panelOpen ? "lg:hidden" : ""}`}>
        <SampleChip />
        {status ? (
          <>
            <Chip icon={<Cpu size={12} />} title={status.ai.provider === "openai" ? `Answers: ${status.ai.chatModel}. Embeddings: ${status.ai.embeddingModel}.` : "No OpenAI key is set, so search and answers run on this machine with a simpler engine. Nothing is sent to an AI provider."}>
              {status.ai.provider === "openai" ? `OpenAI · ${status.ai.chatModel}` : "On-device engine"}
            </Chip>
            <Chip icon={<Database size={12} />} title={status.backend === "supabase" ? "Supabase Postgres with row-level security." : "Embedded Postgres with pgvector, stored in ./.neural on this machine."}>
              {status.backend === "supabase" ? "Supabase" : "Local database"}
            </Chip>
          </>
        ) : null}
        <Chip icon={<EyeOff size={12} className="text-fuchsia-300" />} tone="#b05cff" onClick={() => openView("private")} title="Private Zone entries are encrypted in your browser and are never indexed, searched or sent to the assistant.">
          Private Zone hidden from AI
        </Chip>
      </div>
      <button onClick={() => setRightOpen(true)} className="glass pointer-events-auto grid h-10 w-10 shrink-0 place-items-center !rounded-xl lg:hidden" aria-label="Open dashboard">
        <LayoutDashboard size={18} />
      </button>
    </header>
  );
}

export function Toast() {
  const toast = useStore((s) => s.toast);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-5 z-[70] flex justify-center px-4" aria-live="polite">
      <AnimatePresence>
        {toast ? (
          <motion.p key={toast.id} initial={{ opacity: 0, y: -16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }} className={`glass flex max-w-md items-center gap-2 !rounded-2xl px-4 py-2.5 text-[13px] ${toast.tone === "error" ? "text-rose-100" : "text-ink"}`}>
            {toast.tone === "error" ? <CircleAlert size={15} className="shrink-0 text-rose-400" /> : <Check size={15} className="shrink-0 text-emerald-400" />}
            {toast.text}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Shown once on the home view until the user touches the brain. */
export function Hint() {
  const home = useStore((s) => !s.selected && s.view === "home");
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const done = () => setSeen(true);
    window.addEventListener("pointerdown", done, { once: true });
    window.addEventListener("wheel", done, { once: true, passive: true });
    const t = setTimeout(done, 14000);
    return () => {
      window.removeEventListener("pointerdown", done);
      window.removeEventListener("wheel", done);
      clearTimeout(t);
    };
  }, []);
  return (
    <AnimatePresence>
      {home && !seen ? (
        <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: 1.6 } }} exit={{ opacity: 0 }} className="hud pointer-events-none fixed bottom-[92px] left-1/2 z-10 flex -translate-x-1/2 items-center gap-4 whitespace-nowrap !text-[9.5px] lg:left-[calc(50%-20px)]">
          <span className="flex items-center gap-1.5">
            <RotateCw size={11} /> Drag to rotate
          </span>
          <span className="flex items-center gap-1.5 max-sm:hidden">
            <ZoomIn size={11} /> Scroll to zoom
          </span>
          <span className="flex items-center gap-1.5">
            <MousePointerClick size={11} /> Click a compartment
          </span>
        </motion.p>
      ) : null}
    </AnimatePresence>
  );
}

export function BootOverlay() {
  const boot = useStore((s) => s.boot);
  const error = useStore((s) => s.bootError);
  const loadBoot = useStore((s) => s.loadBoot);
  return (
    <AnimatePresence>
      {!boot ? (
        <motion.div key="boot" exit={{ opacity: 0, transition: { duration: 0.6 } }} className="fixed inset-0 z-[80] grid place-items-center bg-[#030308]/85 backdrop-blur-sm">
          {error ? (
            <div className="glass max-w-sm p-6 text-center" role="alert">
              <CircleAlert size={22} className="mx-auto text-rose-400" />
              <h1 className="mt-3 font-display text-[17px] font-semibold">The brain could not start</h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-dim [overflow-wrap:anywhere]">{error}</p>
              <button className="btn btn-primary mt-4" onClick={() => void loadBoot()}>
                <RotateCw size={14} /> Try again
              </button>
            </div>
          ) : (
            <div className="text-center" role="status">
              <motion.div className="mx-auto h-12 w-12 rounded-full border border-accent/30 border-t-accent" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.1, ease: "linear" }} />
              <p className="hud mt-5">Waking neural pathways</p>
            </div>
          )}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
