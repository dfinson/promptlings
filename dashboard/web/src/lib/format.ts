import { num, str } from "./utils";

export const parse = (v: unknown): number | null => {
  const t = Date.parse(str(v));
  return Number.isFinite(t) ? t : null;
};

const pad = (n: number) => String(n).padStart(2, "0");
export const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function duration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.round(h / 24)} days`;
}

export function ago(v: unknown) {
  const t = parse(v);
  if (t === null) return "never";
  const ms = Date.now() - t;
  if (ms < 45000) return "just now";
  return `${duration(ms)} ago`;
}

export function when(v: unknown) {
  const t = parse(v);
  if (t === null) return "";
  const d = new Date(t);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return hm(d);
  return `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${hm(d)}`;
}

// The full local date and time, for a tooltip beside a short or relative time. Empty when there is no time.
export function full(v: unknown) {
  const t = parse(v);
  if (t === null) return "";
  const d = new Date(t);
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}, ${hm(d)}`;
}

export function untilText(v: unknown) {
  const t = parse(v);
  if (t === null) return "";
  const d = new Date(t);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return hm(d);
  if (d.toDateString() === new Date(now.getTime() + 86400000).toDateString()) return `${hm(d)} tomorrow`;
  return `${hm(d)} on ${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
}

export const credits = (n: unknown) => {
  const v = num(n) || 0;
  return v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v).toLocaleString();
};

export const isToday = (v: unknown) => {
  const t = parse(v);
  return t !== null && new Date(t).toDateString() === new Date().toDateString();
};
