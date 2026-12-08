"use client";
import { create } from "zustand";
import type { CompartmentSlug, ItemType, RegionSlug } from "@/lib/compartments";
import type { Bootstrap, Preferences } from "@/lib/types";

export type View = "home" | "vault" | "workspaces" | "notes" | "people" | "projects" | "archives" | "private";

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init || {};
  const res = await fetch(path, {
    ...rest,
    headers: json !== undefined ? { "content-type": "application/json", ...(rest.headers || {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & { status: number; data: unknown };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

interface State {
  boot: Bootstrap | null;
  bootError: string | null;
  needsLogin: boolean;
  loadBoot: () => Promise<void>;

  hover: RegionSlug | null;
  setHover: (r: RegionSlug | null) => void;

  view: View;
  selected: CompartmentSlug | null;
  openView: (v: View) => void;
  select: (slug: CompartmentSlug | null) => void;
  goHome: () => void;

  /** An item to scroll to and flash, set by search results and assistant sources. */
  highlight: { type: ItemType; id: string } | null;
  setHighlight: (h: { type: ItemType; id: string } | null) => void;

  /** Bumped whenever general items change, so open lists refetch. */
  dataVersion: number;
  touch: () => void;

  quality: "high" | "low";
  setQuality: (q: "high" | "low") => void;

  assistantOpen: boolean;
  setAssistantOpen: (open: boolean) => void;
  leftOpen: boolean;
  rightOpen: boolean;
  setLeftOpen: (open: boolean) => void;
  setRightOpen: (open: boolean) => void;

  /** True while the Private Zone holds a decrypted key in this tab. */
  vaultUnlocked: boolean;
  setVaultUnlocked: (v: boolean) => void;

  setPreferences: (patch: Partial<Pick<Preferences, "waveMode" | "focusMode" | "activeWorkspace">>) => Promise<void>;
  toast: { id: number; text: string; tone: "ok" | "error" } | null;
  notify: (text: string, tone?: "ok" | "error") => void;
}

export const useStore = create<State>((set, get) => ({
  boot: null,
  bootError: null,
  needsLogin: false,
  async loadBoot() {
    try {
      const boot = await api<Bootstrap>("/api/bootstrap");
      set({ boot, bootError: null, needsLogin: false });
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 401) set({ needsLogin: true });
      else set({ bootError: e.message });
    }
  },

  hover: null,
  setHover: (hover) => {
    if (get().hover !== hover) set({ hover });
  },

  view: "home",
  selected: null,
  openView: (view) => set({ view, selected: null, leftOpen: false }),
  select: (selected) => {
    set({ selected, view: "home", leftOpen: false, hover: null });
    if (selected) void get().setPreferences({ activeWorkspace: selected });
  },
  goHome: () => set({ view: "home", selected: null }),

  highlight: null,
  setHighlight: (highlight) => set({ highlight }),

  dataVersion: 0,
  touch: () => {
    set({ dataVersion: get().dataVersion + 1 });
    void get().loadBoot();
  },

  quality: "high",
  setQuality: (quality) => set({ quality }),

  assistantOpen: false,
  setAssistantOpen: (assistantOpen) => set({ assistantOpen }),
  leftOpen: false,
  rightOpen: false,
  setLeftOpen: (leftOpen) => set({ leftOpen, rightOpen: leftOpen ? false : get().rightOpen }),
  setRightOpen: (rightOpen) => set({ rightOpen, leftOpen: rightOpen ? false : get().leftOpen }),

  vaultUnlocked: false,
  setVaultUnlocked: (vaultUnlocked) => set({ vaultUnlocked }),

  async setPreferences(patch) {
    const boot = get().boot;
    if (!boot) return;
    const optimistic = { ...boot.preferences, ...patch };
    if (patch.focusMode !== undefined) optimistic.focusStartedAt = patch.focusMode ? new Date().toISOString() : null;
    set({ boot: { ...boot, preferences: optimistic } });
    try {
      const { preferences } = await api<{ preferences: Preferences }>("/api/preferences", { method: "PATCH", json: patch });
      const latest = get().boot;
      if (latest) set({ boot: { ...latest, preferences } });
    } catch (err) {
      set({ boot });
      get().notify((err as Error).message, "error");
    }
  },

  toast: null,
  notify: (text, tone = "ok") => {
    const id = Date.now();
    set({ toast: { id, text, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 3600);
  },
}));

/** The region the camera should frame: an open workspace, or the Private Zone. */
export function focusRegion(s: Pick<State, "selected" | "view">): RegionSlug | null {
  if (s.selected) return s.selected;
  if (s.view === "private") return "private";
  return null;
}

if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __store: typeof useStore }).__store = useStore;
}
