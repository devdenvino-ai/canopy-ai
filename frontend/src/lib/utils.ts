import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function firstName(name: string): string {
  return name.split(" ")[0] ?? name;
}

export function hashIndex(s: string, len: number): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h % Math.max(1, len);
}

export function timeAgo(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Crisp semantic slate/emerald/teal/amber/steel palette pairs for avatars (light & dark compatible via subtle transparency). */
export const AVATAR_TONES: { bg: string; fg: string }[] = [
  { bg: "rgba(13, 110, 82, 0.14)", fg: "#0D6E52" },
  { bg: "rgba(37, 99, 235, 0.14)", fg: "#1D4ED8" },
  { bg: "rgba(8, 145, 178, 0.14)", fg: "#0E7490" },
  { bg: "rgba(180, 83, 9, 0.14)", fg: "#B45309" },
  { bg: "rgba(190, 24, 93, 0.13)", fg: "#BE185D" },
  { bg: "rgba(71, 85, 105, 0.15)", fg: "#334155" },
  { bg: "rgba(5, 150, 105, 0.14)", fg: "#047857" },
  { bg: "rgba(14, 116, 144, 0.14)", fg: "#155E75" },
];

export const AVATAR_TONES_DARK: { bg: string; fg: string }[] = [
  { bg: "rgba(16, 185, 129, 0.18)", fg: "#6EE7B7" },
  { bg: "rgba(59, 130, 246, 0.18)", fg: "#93C5FD" },
  { bg: "rgba(6, 182, 212, 0.18)", fg: "#67E8F9" },
  { bg: "rgba(245, 158, 11, 0.18)", fg: "#FCD34D" },
  { bg: "rgba(244, 63, 94, 0.18)", fg: "#FDA4AF" },
  { bg: "rgba(148, 163, 184, 0.2)", fg: "#CBD5E1" },
  { bg: "rgba(52, 211, 153, 0.18)", fg: "#6EE7B7" },
  { bg: "rgba(56, 189, 248, 0.18)", fg: "#7DD3FC" },
];

export function toneFor(key: string, isDark = false) {
  const palette = isDark ? AVATAR_TONES_DARK : AVATAR_TONES;
  return palette[hashIndex(key, palette.length)];
}

export const DEPT_COLOR_SWATCHES = [
  "#0D6E52",
  "#2563EB",
  "#0891B2",
  "#C2410C",
  "#BE185D",
  "#0F766E",
  "#334155",
  "#B45309",
];

export const LEVEL_LABELS: Record<number, string> = {
  1: "Junior",
  2: "Mid",
  3: "Senior",
  4: "Staff",
  5: "Principal",
};
