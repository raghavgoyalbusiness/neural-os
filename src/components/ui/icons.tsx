import { BookOpen, Briefcase, Fingerprint, HeartPulse, History, Lightbulb, Lock, Plane, Target, Users, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  history: History,
  briefcase: Briefcase,
  target: Target,
  users: Users,
  lightbulb: Lightbulb,
  plane: Plane,
  fingerprint: Fingerprint,
  "heart-pulse": HeartPulse,
  "book-open": BookOpen,
  lock: Lock,
};

export function CompartmentIcon({ name, className, size = 16 }: { name: string; className?: string; size?: number }) {
  const Icon = ICONS[name] || History;
  return <Icon size={size} strokeWidth={1.6} className={className} aria-hidden />;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${units[i]}`;
}

export function fmtDate(iso: string | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", opts);
}

export function relTime(iso: string | null): string {
  if (!iso) return "";
  const days = Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days === -1) return "tomorrow";
  if (days < 0) return days > -60 ? `in ${-days} days` : `in ${Math.round(-days / 30)} months`;
  if (days < 60) return `${days} days ago`;
  if (days < 730) return `${Math.round(days / 30)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}
