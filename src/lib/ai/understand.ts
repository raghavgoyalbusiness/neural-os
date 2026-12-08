import { COMPARTMENTS, type CompartmentSlug, type ItemType } from "@/lib/compartments";

export interface QueryHints {
  compartments: CompartmentSlug[];
  type: ItemType | null;
  /** Types to favour when ranking, without filtering. */
  preferTypes: ItemType[];
  /** "what are my current goals" style requests: answer from the table, not by similarity. */
  listing: boolean;
  dateFrom: Date | null;
  dateTo: Date | null;
  dateLabel: string | null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function parseDateRange(text: string, now = new Date()): Pick<QueryHints, "dateFrom" | "dateTo" | "dateLabel"> {
  const t = text.toLowerCase();
  const y = now.getFullYear();
  const m = now.getMonth();
  const day = startOfDay(now);
  const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  if (/\blast month\b/.test(t)) return { dateFrom: new Date(y, m - 1, 1), dateTo: new Date(y, m, 1), dateLabel: "last month" };
  if (/\bthis month\b/.test(t)) return { dateFrom: new Date(y, m, 1), dateTo: new Date(y, m + 1, 1), dateLabel: "this month" };
  if (/\blast week\b/.test(t)) {
    const monday = add(day, -((day.getDay() + 6) % 7));
    return { dateFrom: add(monday, -7), dateTo: monday, dateLabel: "last week" };
  }
  if (/\bthis week\b/.test(t)) {
    const monday = add(day, -((day.getDay() + 6) % 7));
    return { dateFrom: monday, dateTo: add(monday, 7), dateLabel: "this week" };
  }
  if (/\byesterday\b/.test(t)) return { dateFrom: add(day, -1), dateTo: day, dateLabel: "yesterday" };
  if (/\btoday\b/.test(t)) return { dateFrom: day, dateTo: add(day, 1), dateLabel: "today" };
  if (/\blast year\b/.test(t)) return { dateFrom: new Date(y - 1, 0, 1), dateTo: new Date(y, 0, 1), dateLabel: "last year" };
  if (/\bthis year\b/.test(t)) return { dateFrom: new Date(y, 0, 1), dateTo: new Date(y + 1, 0, 1), dateLabel: "this year" };
  const named = t.match(new RegExp(`\\bin (${MONTHS.join("|")})(?: (\\d{4}))?\\b`));
  if (named) {
    const mi = MONTHS.indexOf(named[1]);
    let year = named[2] ? Number(named[2]) : y;
    if (!named[2] && mi > m) year -= 1;
    return { dateFrom: new Date(year, mi, 1), dateTo: new Date(year, mi + 1, 1), dateLabel: `${named[1][0].toUpperCase()}${named[1].slice(1)} ${year}` };
  }
  return { dateFrom: null, dateTo: null, dateLabel: null };
}

/** Rank compartments by how many of their cue words appear in the text. */
export function rankCompartments(text: string): { slug: CompartmentSlug; score: number }[] {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9' ]+/g, " ")} `;
  return COMPARTMENTS.map((c) => {
    let score = 0;
    for (const cue of c.cues) if (t.includes(` ${cue} `) || t.includes(` ${cue}s `)) score += cue.includes(" ") ? 2 : 1;
    if (t.includes(` ${c.slug} `) || t.includes(` ${c.name.toLowerCase()} `)) score += 2;
    return { slug: c.slug, score };
  })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
}

const TYPE_WORDS: [RegExp, ItemType, CompartmentSlug | null][] = [
  [/\bgoals?\b|\bambitions?\b|\bbucket list\b/, "goal", "goals"],
  [/\bprojects?\b/, "project", null],
  [/\b(people|contacts?|investors?|founders?|friends?)\b/, "person", "people"],
  [/\bdocuments?\b|\bfiles?\b|\bpdfs?\b/, "document", null],
  [/\bnotes?\b/, "note", null],
];

export function understand(text: string, now = new Date()): QueryHints {
  const t = text.toLowerCase();
  const ranked = rankCompartments(text);
  let type: ItemType | null = null;
  const compartments = ranked.slice(0, 3).map((r) => r.slug);
  for (const [re, kind, slug] of TYPE_WORDS) {
    if (re.test(t)) {
      type = kind;
      if (slug && !compartments.includes(slug)) compartments.unshift(slug);
      break;
    }
  }
  const listing =
    type != null &&
    /\b(what are|what're|list|show( me)?|which|give me|tell me)\b.*\b(my|the|all|current|active)\b/.test(t) &&
    !/\babout\b|\bwith\b|\bregarding\b/.test(t);
  const preferTypes: ItemType[] = /\b(discuss(ed)?|talk(ed)?|spoke|said|conversation|call|meeting|chat(ted)?|happened|told)\b/.test(t) ? ["memory"] : [];
  return { compartments, type, preferTypes, listing, ...parseDateRange(text, now) };
}
