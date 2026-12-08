"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, Crosshair, HardDrive, Leaf, Moon, Palette, Timer, X, Zap } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { COMPARTMENT_BY_SLUG, isCompartmentSlug } from "@/lib/compartments";
import type { Preferences } from "@/lib/types";
import { useStore } from "@/store";
import { fmtBytes } from "./icons";

const MODES: { id: Preferences["waveMode"]; label: string; icon: typeof Zap; color: string; hint: string; wave: [number, number, number][] }[] = [
  { id: "focus", label: "Focus", icon: Crosshair, color: "#5ad7ff", hint: "Steady and even.", wave: [[1.0, 2.2, 1.6], [0.35, 5.1, 2.4]] },
  { id: "creative", label: "Creative", icon: Palette, color: "#ff4fa3", hint: "Lively, more colour and motion.", wave: [[0.8, 1.7, 2.6], [0.5, 4.3, 3.4], [0.3, 9.0, 4.4]] },
  { id: "relax", label: "Relax", icon: Leaf, color: "#34d399", hint: "Slow, soft rhythm.", wave: [[1.0, 1.1, 0.8], [0.25, 2.3, 1.0]] },
  { id: "deep", label: "Deep work", icon: Moon, color: "#8b6cff", hint: "Dimmed and quiet.", wave: [[1.0, 0.7, 0.45], [0.18, 1.6, 0.6]] },
];

function Waveform({ mode }: { mode: Preferences["waveMode"] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const amp = { v: 1 };
    const draw = (now: number) => {
      const dpr = Math.min(window.devicePixelRatio, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const m = MODES.find((x) => x.id === modeRef.current)!;
      const t = now / 1000;
      const total = m.wave.reduce((a, c) => a + c[0], 0);
      for (let layer = 2; layer >= 0; layer--) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 2) {
          const u = x / w;
          let y = 0;
          for (const [a, f, s] of m.wave) y += a * Math.sin(u * f * Math.PI * 2 + t * s + layer * 0.7);
          const env = Math.sin(u * Math.PI) ** 0.8;
          const py = h / 2 + (y / total) * env * (h * 0.36) * amp.v * (1 - layer * 0.22);
          if (x === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.strokeStyle = m.color;
        ctx.globalAlpha = layer === 0 ? 1 : 0.32 - layer * 0.08;
        ctx.lineWidth = layer === 0 ? 1.8 : 1;
        ctx.shadowColor = m.color;
        ctx.shadowBlur = layer === 0 ? 12 : 0;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="h-[64px] w-full" aria-hidden />;
}

function CardHead({ icon: Icon, title, right }: { icon: typeof Zap; title: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <Icon size={14} strokeWidth={1.7} className="text-[#b3a2ff]" />
      <h2 className="hud !text-[10.5px] !text-ink">{title}</h2>
      <span className="ml-auto">{right}</span>
    </div>
  );
}

function BrainWaves() {
  const mode = useStore((s) => s.boot?.preferences.waveMode ?? "focus");
  const setPreferences = useStore((s) => s.setPreferences);
  const current = MODES.find((m) => m.id === mode)!;
  return (
    <section className="glass p-4" aria-label="Brain waves">
      <CardHead icon={Activity} title="Brain Waves" right={<span className="hud !text-[9px]" style={{ color: current.color }}>{current.label}</span>} />
      <div className="rounded-xl bg-black/30 px-1">
        <Waveform mode={mode} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Productivity mode">
        {MODES.map((m) => {
          const on = m.id === mode;
          return (
            <button
              key={m.id}
              role="radio"
              aria-checked={on}
              onClick={() => setPreferences({ waveMode: m.id })}
              className="flex items-center gap-2 rounded-xl border px-2.5 py-2 text-[12px] transition-all"
              style={{
                borderColor: on ? `${m.color}99` : "rgba(150,160,255,0.14)",
                background: on ? `${m.color}1f` : "rgba(255,255,255,0.03)",
                color: on ? "#fff" : "#9aa0c8",
                boxShadow: on ? `0 0 18px -6px ${m.color}` : "none",
              }}
            >
              <m.icon size={13} style={{ color: m.color }} />
              {m.label}
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[10.5px] leading-snug text-faint">{current.hint} A visual mode for the interface, not a reading of your brain.</p>
    </section>
  );
}

const everySecond = (cb: () => void) => {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
};
const nowSeconds = () => Math.floor(Date.now() / 1000);

function useElapsed(startIso: string | null) {
  const now = useSyncExternalStore(everySecond, nowSeconds, () => 0);
  if (!startIso || !now) return "00:00:00";
  const s = Math.max(0, now - Math.floor(new Date(startIso).getTime() / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function FocusMode() {
  const prefs = useStore((s) => s.boot?.preferences);
  const setPreferences = useStore((s) => s.setPreferences);
  const select = useStore((s) => s.select);
  const on = prefs?.focusMode ?? false;
  const elapsed = useElapsed(on ? (prefs?.focusStartedAt ?? null) : null);
  const ws = prefs?.activeWorkspace && isCompartmentSlug(prefs.activeWorkspace) ? COMPARTMENT_BY_SLUG[prefs.activeWorkspace] : null;
  return (
    <section className="glass p-4" aria-label="Focus mode">
      <CardHead
        icon={Zap}
        title="Focus Mode"
        right={
          <button
            role="switch"
            aria-checked={on}
            aria-label="Focus mode"
            onClick={() => setPreferences({ focusMode: !on })}
            className={`relative h-[22px] w-[40px] rounded-full border transition-colors ${on ? "border-transparent bg-gradient-to-r from-[#7b5cff] to-[#4f7dff] shadow-[0_0_16px_-2px_#7b5cff]" : "border-line bg-white/[0.06]"}`}
          >
            <motion.span layout transition={{ type: "spring", stiffness: 520, damping: 32 }} className={`absolute top-[2px] h-4 w-4 rounded-full bg-white ${on ? "right-[2px]" : "left-[2px]"}`} />
          </button>
        }
      />
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11.5px] text-dim">Active workspace</span>
          {ws ? (
            <button onClick={() => select(ws.slug)} className="flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-[12.5px] font-medium hover:bg-white/[0.07]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: ws.color, boxShadow: `0 0 8px ${ws.color}` }} />
              {ws.name}
            </button>
          ) : (
            <span className="text-[12px] text-faint">None yet</span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-[11.5px] text-dim">
            <Timer size={12} /> Session
          </span>
          <span className={`font-mono text-[19px] tabular-nums tracking-tight ${on ? "text-ink" : "text-faint"}`} aria-live="off">
            {elapsed}
          </span>
        </div>
      </div>
      <p className="mt-2.5 text-[10.5px] leading-snug text-faint">{on ? "Everything but your active workspace is dimmed." : "Turn on to dim distractions and time the session."}</p>
    </section>
  );
}

function MemoryStorage() {
  const storage = useStore((s) => s.boot?.storage);
  if (!storage) return null;
  const pct = Math.min(100, (storage.usedBytes / storage.quotaBytes) * 100);
  const shown = Math.max(pct, storage.usedBytes > 0 ? 1.2 : 0);
  const rows: [string, string][] = [
    ["Total capacity", fmtBytes(storage.quotaBytes)],
    ["Used", fmtBytes(storage.usedBytes)],
    ["Available", fmtBytes(Math.max(0, storage.quotaBytes - storage.usedBytes))],
  ];
  return (
    <section className="glass p-4" aria-label="Memory storage">
      <CardHead icon={HardDrive} title="Memory Storage" right={<span className="font-mono text-[10.5px] tabular-nums text-dim">{pct < 0.1 && pct > 0 ? "<0.1" : pct.toFixed(1)}%</span>} />
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Storage used">
        <motion.div initial={{ width: 0 }} animate={{ width: `${shown}%` }} transition={{ duration: 0.9, ease: "easeOut" }} className="h-full rounded-full bg-gradient-to-r from-[#7b5cff] via-[#4f7dff] to-[#5ad7ff] shadow-[0_0_12px_#5a7dff]" />
      </div>
      <dl className="mt-3 space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between">
            <dt className="text-[11.5px] text-dim">{k}</dt>
            <dd className="font-mono text-[12.5px] tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2.5 border-t border-line pt-2.5 text-[10.5px] leading-snug text-faint">
        {storage.items} items · {storage.indexedChunks} indexed chunks. Files {fmtBytes(storage.documentBytes)}, text {fmtBytes(storage.textBytes)}, search index {fmtBytes(storage.indexBytes)}.
      </p>
    </section>
  );
}

export function RightRail() {
  const hidden = useStore((s) => Boolean(s.selected) || s.view !== "home");
  const rightOpen = useStore((s) => s.rightOpen);
  const setRightOpen = useStore((s) => s.setRightOpen);
  return (
    <>
      <AnimatePresence>
        {rightOpen ? <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setRightOpen(false)} className="fixed inset-0 z-30 bg-black/60 lg:hidden" /> : null}
      </AnimatePresence>
      <aside
        aria-label="Dashboard"
        className={`scroll-thin fixed bottom-4 right-4 top-4 z-40 flex w-[284px] flex-col gap-3 overflow-y-auto transition-[transform,opacity] duration-500 max-lg:w-[min(300px,calc(100vw-2rem))] ${
          rightOpen ? "translate-x-0 opacity-100" : `max-lg:translate-x-[120%] ${hidden ? "lg:pointer-events-none lg:translate-x-[110%] lg:opacity-0" : ""}`
        }`}
      >
        <button onClick={() => setRightOpen(false)} className="glass ml-auto grid h-9 w-9 shrink-0 place-items-center !rounded-xl lg:hidden" aria-label="Close dashboard">
          <X size={16} />
        </button>
        <BrainWaves />
        <FocusMode />
        <MemoryStorage />
      </aside>
    </>
  );
}
