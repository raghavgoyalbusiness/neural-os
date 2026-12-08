"use client";
import { EyeOff, Lock } from "lucide-react";
import { useEffect, useRef } from "react";
import { COMPARTMENT_BY_SLUG, type CompartmentSlug, type RegionSlug } from "@/lib/compartments";
import { ALL_REGIONS, regionColor } from "@/components/brain/shape";
import { frostNode, labelNodes } from "@/components/brain/labels";
import { useStore } from "@/store";
import { CompartmentIcon } from "./icons";

function Label({ slug }: { slug: RegionSlug }) {
  const root = useRef<HTMLButtonElement>(null);
  const hover = useStore((s) => s.hover === slug);
  const count = useStore((s) => (slug === "private" ? 0 : Object.values(s.boot?.counts[slug] || {}).reduce((a, b) => a + (b || 0), 0)));
  const setHover = useStore((s) => s.setHover);
  const color = regionColor(slug);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const svg = document.getElementById("label-lines");
    labelNodes.set(slug, {
      root: el,
      line: svg?.querySelector<SVGLineElement>(`line[data-slug="${slug}"]`) ?? null,
      dot: svg?.querySelector<SVGCircleElement>(`circle[data-slug="${slug}"]`) ?? null,
    });
    return () => void labelNodes.delete(slug);
  }, [slug]);

  const open = () => {
    const s = useStore.getState();
    if (slug === "private") s.openView("private");
    else s.select(slug as CompartmentSlug);
  };

  if (slug === "private") {
    return (
      <button
        ref={root}
        onClick={open}
        onPointerEnter={() => setHover(slug)}
        onPointerLeave={() => setHover(null)}
        style={{ opacity: 0, color: "#f0deff" }}
        className="absolute left-0 top-0 flex flex-col items-center gap-1.5 will-change-transform"
        aria-label="Open Private Zone"
      >
        <span className="flex items-center gap-2">
          <Lock size={20} strokeWidth={1.7} className="drop-shadow-[0_0_10px_rgba(200,140,255,0.9)]" />
          <EyeOff size={15} strokeWidth={1.6} className="opacity-80" />
        </span>
        <span className="font-mono text-[9.5px] font-medium tracking-[0.28em] drop-shadow-[0_0_8px_rgba(0,0,0,0.9)]">PRIVATE ZONE</span>
        <span className="flex gap-[3px]" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="h-[3px] w-[5px] rounded-[1px] bg-fuchsia-200" style={{ animation: `cipher ${0.9 + (i % 3) * 0.35}s ${i * 0.13}s infinite` }} />
          ))}
        </span>
      </button>
    );
  }

  const def = COMPARTMENT_BY_SLUG[slug];
  return (
    <button
      ref={root}
      onClick={open}
      onPointerEnter={() => setHover(slug)}
      onPointerLeave={() => setHover(null)}
      style={{ opacity: 0, borderColor: hover ? color : `${color}55`, boxShadow: hover ? `0 0 22px -4px ${color}` : "none" }}
      className="absolute left-0 top-0 flex items-center gap-2 rounded-full border bg-[#070812]/75 py-1 pl-1.5 pr-3 backdrop-blur-md transition-[box-shadow,border-color] duration-200 will-change-transform max-md:gap-1.5 max-md:pr-2"
      aria-label={`Open ${def.name}`}
    >
      <span className="grid h-5 w-5 place-items-center rounded-full" style={{ background: `${color}26`, color }}>
        <CompartmentIcon name={def.icon} size={12} />
      </span>
      <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-ink max-md:text-[9px] max-md:tracking-[0.12em]">{def.name.toUpperCase()}</span>
      <span className="font-mono text-[10px] tabular-nums max-md:hidden" style={{ color }}>
        {count}
      </span>
    </button>
  );
}

/** Callouts that track the brain. Positions are written by the canvas frame loop. */
export function Labels() {
  const frost = useRef<HTMLDivElement>(null);
  useEffect(() => {
    frostNode.current = frost.current;
    return () => {
      frostNode.current = null;
    };
  }, []);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Real blur over the Private Zone: whatever the brain draws there is unreadable. */}
      <div
        ref={frost}
        style={{ opacity: 0 }}
        className="absolute left-0 top-0 rounded-full will-change-transform [backdrop-filter:blur(7px)_saturate(130%)] [mask-image:radial-gradient(closest-side,#000_55%,transparent)]"
      />
      <svg id="label-lines" className="absolute inset-0 h-full w-full">
        {ALL_REGIONS.filter((r) => r !== "private").map((slug) => (
          <g key={slug}>
            <line data-slug={slug} stroke={regionColor(slug)} strokeWidth={1} style={{ opacity: 0 }} />
            <circle data-slug={slug} r={3} fill={regionColor(slug)} style={{ opacity: 0, filter: `drop-shadow(0 0 4px ${regionColor(slug)})` }} />
          </g>
        ))}
      </svg>
      {ALL_REGIONS.map((slug) => (
        <Label key={slug} slug={slug} />
      ))}
    </div>
  );
}
