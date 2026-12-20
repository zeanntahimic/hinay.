// Small helpers for text, dates and times. Dates are "YYYY-MM-DD" strings everywhere,
// in the device's own time zone, because they sort and compare correctly as plain text.

/** Find an element that is known to be on the page. */
export const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
/** The current value of a form field. */
export const val = (sel: string) => $<HTMLInputElement>(sel).value;
/** The value of the chosen radio button in a group. */
export const picked = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? "";

/* ---------- text ---------- */
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Make any value safe to put inside HTML. Use it on everything that comes from the user or storage. */
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
export const short = (t: string, n = 34) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Escape text and turn web addresses into links. */
export const linkify = (t: string) =>
  t.split(/(https?:\/\/[^\s<>"]+)/).map((part, i) =>
    // split() with a capture group puts the matches at the odd positions
    i % 2 ? `<a href="${esc(part)}" target="_blank" rel="noopener">${esc(short(part, 46))}</a>` : esc(part)).join("");

/* ---------- dates ---------- */
export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DOWL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
export const today = () => ymd(new Date());
/** Whole days from a to b. */
export const diff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
/** True for a real calendar date (so "2026-02-31" is false). */
export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parse(s)) === s;
export const firstOfMonth = (s: string) => { const d = parse(s); return new Date(d.getFullYear(), d.getMonth(), 1); };
export const fmtDay = (s: string) => { const d = parse(s); return `${DOW[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}`; };
export function relDay(s: string) {
  const n = diff(today(), s);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/* ---------- times: "HH:MM" text <-> minutes since midnight ---------- */
export const isTime = (s: unknown): s is string => typeof s === "string" && /^\d{1,2}:\d{2}$/.test(s);
/** "13:30" -> 810. Gives null when there is no time. */
export const tm = (s: string | undefined): number | null => {
  if (!isTime(s)) return null;
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};
/** Like tm(), for values already checked to be times. */
export const mins = (s: string) => tm(s) ?? 0;
export const fmtTime = (t: string) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${(h % 24) % 12 || 12}${m ? ":" + pad(m) : ""} ${h % 24 >= 12 ? "PM" : "AM"}`;
};
const fmtMins = (n: number) => fmtTime(`${pad(Math.floor(n / 60))}:${pad(Math.round(n % 60))}`);
export const fmtRange = (a: number, b: number) => `${fmtMins(a)}–${fmtMins(b)}`;
/** Hours for people: 1.5 -> "1.5h", 0.5 -> "30m". */
export const fmtH = (hours: number) => {
  const h = Math.round((hours || 0) * 100) / 100;
  return h > 0 && h < 1 ? `${Math.round(h * 60)}m` : `${h}h`;
};

/* ---------- other ---------- */
export const uid = () => "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
/** Each course name always gets the same one of six colors. */
export function courseColor(name: string) {
  if (!name) return "var(--muted)";
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `var(--c${(h % 6) + 1})`;
}
