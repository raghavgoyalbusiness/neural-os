/**
 * Static description of the brain's compartments, shared by the 3D scene, the
 * UI and the server. The database stores one row per user per compartment
 * (so RLS applies and names can be personalised); `slug` is the join key.
 */
export type ItemType = "memory" | "note" | "project" | "person" | "goal" | "document";

export type CompartmentSlug =
  | "memories"
  | "work"
  | "goals"
  | "people"
  | "ideas"
  | "travel"
  | "personal"
  | "health"
  | "learning";

export type RegionSlug = CompartmentSlug | "private";

export interface CompartmentDef {
  slug: CompartmentSlug;
  name: string;
  color: string;
  icon: string;
  tagline: string;
  defaultType: ItemType;
  types: ItemType[];
  categories: string[];
  layout: "timeline" | "cards" | "goals" | "people";
  /** Words that suggest this compartment when the assistant routes text. */
  cues: string[];
}

export const COMPARTMENTS: CompartmentDef[] = [
  {
    slug: "memories",
    name: "Memories",
    color: "#a855f7",
    icon: "history",
    tagline: "Moments, conversations and milestones worth keeping.",
    defaultType: "memory",
    types: ["memory", "note", "document"],
    categories: ["Personal memories", "Conversations", "Life events", "Experiences", "People I've met", "Milestones"],
    layout: "timeline",
    cues: ["remember", "memory", "memories", "happened", "conversation", "talked", "birthday", "wedding", "milestone", "moment", "event", "experience"],
  },
  {
    slug: "work",
    name: "Work",
    color: "#2f7bff",
    icon: "briefcase",
    tagline: "Companies, operations, meetings and the documents behind them.",
    defaultType: "note",
    types: ["note", "project", "memory", "document", "person"],
    categories: ["Companies", "Operations", "Jobs", "Documents", "Meetings", "Contacts"],
    layout: "cards",
    cues: ["work", "company", "business", "meeting", "client", "contract", "supplier", "manufacturing", "operations", "revenue", "invoice", "job", "office", "deal", "project", "launch", "factory", "production", "margin"],
  },
  {
    slug: "goals",
    name: "Goals",
    color: "#34d399",
    icon: "target",
    tagline: "What you are aiming at, near and far.",
    defaultType: "goal",
    types: ["goal", "note", "project"],
    categories: ["Short-term", "Long-term", "Vision board", "Career milestones", "Achievements", "Bucket list"],
    layout: "goals",
    cues: ["goal", "goals", "ambition", "target", "aim", "achieve", "achievement", "milestone", "bucket list", "vision", "resolution", "by the end of"],
  },
  {
    slug: "people",
    name: "People",
    color: "#f5c542",
    icon: "users",
    tagline: "Everyone who matters, and what you know about them.",
    defaultType: "person",
    types: ["person", "memory", "note"],
    categories: ["Friends", "Family", "Professional network", "Investors", "Founders", "Key relationships"],
    layout: "people",
    cues: ["met", "friend", "family", "investor", "founder", "mentor", "colleague", "contact", "person", "people", "introduced", "network", "brother", "sister", "mum", "dad", "partner", "cofounder"],
  },
  {
    slug: "ideas",
    name: "Ideas",
    color: "#ff4fa3",
    icon: "lightbulb",
    tagline: "Startup ideas, product concepts and stray sparks.",
    defaultType: "note",
    types: ["note", "project", "memory"],
    categories: ["Startup ideas", "Product concepts", "Creative ideas", "Random thoughts", "Business opportunities"],
    layout: "cards",
    cues: ["idea", "ideas", "startup idea", "concept", "what if", "opportunity", "invention", "brainstorm", "thought", "pitch", "product concept"],
  },
  {
    slug: "travel",
    name: "Travel",
    color: "#22d3ee",
    icon: "plane",
    tagline: "Where you have been and where you are going next.",
    defaultType: "memory",
    types: ["memory", "note", "document", "goal"],
    categories: ["Countries visited", "Travel memories", "Itineraries", "Places to visit", "Photographs"],
    layout: "timeline",
    cues: ["travel", "trip", "flight", "visited", "country", "itinerary", "hotel", "holiday", "vacation", "airport", "city", "beach", "visa", "places to visit"],
  },
  {
    slug: "personal",
    name: "Personal",
    color: "#8b6cff",
    icon: "fingerprint",
    tagline: "Journal entries, preferences, habits and reflections.",
    defaultType: "note",
    types: ["note", "memory", "goal"],
    categories: ["Journal", "Preferences", "Habits", "Experiences", "Reflections"],
    layout: "cards",
    cues: ["journal", "prefer", "preference", "favourite", "favorite", "habit", "reflection", "feel", "feeling", "mood", "grateful", "diary", "i like", "i love", "i hate"],
  },
  {
    slug: "health",
    name: "Health",
    color: "#ff8a3d",
    icon: "heart-pulse",
    tagline: "Training, sleep and wellness, logged in your own words.",
    defaultType: "memory",
    types: ["memory", "note", "goal", "document"],
    categories: ["Fitness", "Sleep", "Exercise", "Wellness", "Health records"],
    layout: "timeline",
    cues: ["health", "fitness", "gym", "workout", "run", "ran", "sleep", "slept", "exercise", "diet", "weight", "doctor", "wellness", "steps", "protein", "meditation", "blood"],
  },
  {
    slug: "learning",
    name: "Learning",
    color: "#6d7bff",
    icon: "book-open",
    tagline: "Books, courses, research and the notes you took.",
    defaultType: "note",
    types: ["note", "document", "goal", "project"],
    categories: ["Books", "Courses", "Research", "Skills", "Notes", "Knowledge library"],
    layout: "cards",
    cues: ["book", "read", "reading", "course", "learn", "learning", "study", "research", "skill", "lecture", "paper", "notes on", "tutorial", "podcast"],
  },
];

export const PRIVATE_REGION = {
  slug: "private" as const,
  name: "Private Zone",
  color: "#b05cff",
  icon: "lock",
};

export const COMPARTMENT_BY_SLUG = Object.fromEntries(COMPARTMENTS.map((c) => [c.slug, c])) as Record<
  CompartmentSlug,
  CompartmentDef
>;

export const ITEM_TYPES: ItemType[] = ["memory", "note", "project", "person", "goal", "document"];

export const TYPE_LABEL: Record<ItemType, { one: string; many: string }> = {
  memory: { one: "Memory", many: "Memories" },
  note: { one: "Note", many: "Notes" },
  project: { one: "Project", many: "Projects" },
  person: { one: "Person", many: "People" },
  goal: { one: "Goal", many: "Goals" },
  document: { one: "Document", many: "Documents" },
};

export function isCompartmentSlug(v: unknown): v is CompartmentSlug {
  return typeof v === "string" && v in COMPARTMENT_BY_SLUG;
}
