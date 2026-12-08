import type { CompartmentSlug, ItemType } from "./compartments";

export interface Item {
  id: string;
  type: ItemType;
  compartment: CompartmentSlug;
  title: string;
  body: string;
  category: string | null;
  tags: string[];
  date: string | null;
  status: "planned" | "active" | "paused" | "done" | null;
  progress: number | null;
  meta: Record<string, unknown>;
  source: "manual" | "assistant" | "upload" | "sample";
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ItemInput {
  type: ItemType;
  compartment: CompartmentSlug;
  title: string;
  body?: string;
  category?: string | null;
  tags?: string[];
  date?: string | null;
  status?: Item["status"];
  progress?: number | null;
  meta?: Record<string, unknown>;
  source?: Item["source"];
}

export interface Preferences {
  waveMode: "focus" | "creative" | "relax" | "deep";
  focusMode: boolean;
  focusStartedAt: string | null;
  activeWorkspace: string | null;
  storageQuotaBytes: number;
  sampleDataLoaded: boolean;
}

export interface StorageStats {
  quotaBytes: number;
  usedBytes: number;
  documentBytes: number;
  textBytes: number;
  indexBytes: number;
  items: number;
  indexedChunks: number;
}

export interface SystemStatus {
  backend: "local" | "supabase";
  ai: { provider: "openai" | "local"; chatModel: string; embeddingModel: string };
}

export interface Bootstrap {
  user: { id: string; email: string | null; displayName: string };
  status: SystemStatus;
  preferences: Preferences;
  storage: StorageStats;
  counts: Record<string, Partial<Record<ItemType, number>>>;
  private: { configured: boolean };
  sampleItems: number;
}

export interface SearchHit {
  type: ItemType;
  id: string;
  compartment: CompartmentSlug;
  title: string;
  snippet: string;
  date: string | null;
  score: number;
}

export interface SaveProposal {
  type: ItemType;
  title: string;
  body: string;
  suggested: CompartmentSlug[];
  meta?: Record<string, unknown>;
  date?: string | null;
}

export interface AssistantReply {
  reply: string;
  sources: SearchHit[];
  proposal: SaveProposal | null;
  engine: "openai" | "local";
  /** True when the message asked about the Private Zone and was declined. */
  privateDeclined?: boolean;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}
