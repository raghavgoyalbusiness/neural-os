import type { RegionSlug } from "@/lib/compartments";

/**
 * DOM nodes for the callout labels. The DOM layer registers them here and the
 * frame loop inside the canvas moves them; React never touches their style.
 */
export interface LabelNodes {
  root: HTMLElement;
  line: SVGLineElement | null;
  dot: SVGCircleElement | null;
}

export const labelNodes = new Map<RegionSlug, LabelNodes>();
export const frostNode: { current: HTMLElement | null } = { current: null };
