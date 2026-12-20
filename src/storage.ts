// Saving and loading. In Phase 1 everything lives in this browser's localStorage.
// The save functions are async on purpose: Phase 2 will also send changes to a server here,
// and the rest of the app will not need to change.

import { DEFAULT_SETTINGS, S, TYPES, dataChanged, type CarryReport, type ClassSlot, type Item, type NewItem, type PlannerData, type Settings, type Week } from "./state";
import { isDate, isTime, pad, today, uid } from "./utils";
import { toast } from "./ui/sheet";

const DATA_KEY = "hinay-v1"; // same key and shape as the original Hinay
const REPORT_KEY = "hinay-report";

/* ---------- cleaning: never trust the shape of stored or imported data ---------- */
type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === "object" && x !== null && !Array.isArray(x);
const text = (x: unknown, max: number) => (typeof x === "string" || typeof x === "number" ? String(x).slice(0, max) : "");
const number = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
/** "9:05" -> "09:05", anything that isn't a time -> "" */
const time = (x: unknown) => (isTime(x) ? x.split(":").map((n) => pad(Number(n))).join(":") : "");

/** Keep only known fields, with safe types and lengths. Gives null if it can't be a real item. */
function cleanItem(x: unknown): Item | null {
  if (!isObject(x) || !isDate(x.date)) return null;
  const type = x.type as Item["type"];
  if (type !== "change" && !Object.hasOwn(TYPES, String(type))) return null;
  const it: Item = {
    id: text(x.id, 100) || uid(),
    type,
    title: text(x.title, 140),
    course: text(x.course, 40),
    date: x.date,
    time: time(x.time),
    hours: Math.max(0, number(x.hours)),
    done: !!x.done,
    parent: text(x.parent, 100),
    notes: text(x.notes, 4000),
    created: number(x.created) || Date.now(),
  };
  // Optional fields are only stored when they have a value.
  if (time(x.end)) it.end = time(x.end);
  if (isDate(x.start)) it.start = x.start;
  if (x.changeKind) it.changeKind = text(x.changeKind, 20);
  if (x.ref) it.ref = text(x.ref, 100);
  if (number(x.carryCount) > 0) it.carryCount = number(x.carryCount);
  const missed = Array.isArray(x.missed) ? x.missed.filter(isDate).slice(-20) : [];
  if (missed.length) it.missed = missed;
  if (isDate(x.carriedFrom)) it.carriedFrom = x.carriedFrom;
  if (x.tentative === true) it.tentative = true;
  if (x.gcalId) it.gcalId = text(x.gcalId, 200);
  return it;
}

function cleanSettings(x: unknown): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (!isObject(x)) return out;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const v = x[key], fallback = DEFAULT_SETTINGS[key];
    if (typeof fallback === "number") {
      if (v !== "" && v != null && Number.isFinite(Number(v))) Object.assign(out, { [key]: Number(v) });
    } else if (key === "name") out.name = text(v, 30);
    else if (key === "prioritySubjects") out.prioritySubjects = text(v, 200);
    else if (key === "studyNotes") out.studyNotes = text(v, 500);
    else if (key === "theme") { if (v === "light" || v === "dark") out.theme = v; }
    else if (time(v)) Object.assign(out, { [key]: time(v) });
  }
  return out;
}

function cleanWeek(x: unknown): Week {
  const out: Week = { classes: [], wake: {} };
  if (!isObject(x)) return out;
  for (const c of Array.isArray(x.classes) ? x.classes : []) {
    if (!isObject(c)) continue;
    const day = Number(c.day), start = time(c.start), end = time(c.end);
    if (!Number.isInteger(day) || day < 0 || day > 6 || !start || !end) continue;
    const slot: ClassSlot = { id: text(c.id, 100) || "c" + uid(), day, title: text(c.title, 60), start, end };
    if (c.kind) slot.kind = text(c.kind, 20);
    out.classes.push(slot);
  }
  if (isObject(x.wake)) for (const [day, t] of Object.entries(x.wake)) if (/^[0-6]$/.test(day) && time(t)) out.wake[day] = time(t);
  return out;
}

function cleanData(raw: Loose): PlannerData {
  const items = Array.isArray(raw.items) ? raw.items.map(cleanItem).filter((i) => i !== null) : [];
  return { items, settings: cleanSettings(raw.settings), week: cleanWeek(raw.week) };
}

/* ---------- load and save ---------- */
/** Read the saved planner into S. Does not redraw. */
export function loadData() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(DATA_KEY);
    const parsed: unknown = JSON.parse(raw ?? "null");
    if (isObject(parsed)) Object.assign(S, cleanData(parsed));
  } catch {
    // Unreadable data: keep a copy, because the next save writes over the original.
    try { if (raw) localStorage.setItem(DATA_KEY + "-broken", raw); } catch { /* nothing more we can do */ }
  }
  S.version++;
}

function save() {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(currentData()));
  } catch {
    toast("Couldn't save. This device's storage is full or blocked. Download a backup from Settings.");
  }
  dataChanged();
}

export const currentData = (): PlannerData => ({ items: S.items, settings: S.settings, week: S.week });

/** Add an item, or replace the one with the same id. */
export async function put(it: NewItem) {
  const row = cleanItem(it);
  if (!row) return;
  S.items = S.items.some((x) => x.id === row.id) ? S.items.map((x) => (x.id === row.id ? row : x)) : [...S.items, row];
  save();
}
export async function del(id: string) { S.items = S.items.filter((i) => i.id !== id); save(); }
export async function putSettings(s: Settings) { S.settings = s; save(); }
export async function putWeek(w: Week) { S.week = w; save(); }
export async function replaceAll(d: PlannerData) { Object.assign(S, d); save(); }

/** Another tab (or the installed app) saved something: use its data instead of overwriting it later. */
export function watchOtherTabs() {
  window.addEventListener("storage", (e) => {
    if (e.key === DATA_KEY) { loadData(); dataChanged(); }
  });
}

/* ---------- import ---------- */
export type ImportResult = { ok: true; data: PlannerData; skipped: number } | { ok: false; error: string };

/** Check text from a backup file or a paste. Nothing is saved here. */
export function readImport(json: string): ImportResult {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false, error: "That isn't valid JSON. Copy the whole text, from the first { to the last }." }; }
  if (!isObject(raw) || !Array.isArray(raw.items)) return { ok: false, error: "This doesn't look like Hinay data. It should have an \"items\" list." };
  const data = cleanData(raw);
  // Data from the original Hinay has no theme in it, so keep the one in use.
  if (!isObject(raw.settings) || !raw.settings.theme) data.settings.theme = S.settings.theme;
  return { ok: true, data, skipped: raw.items.length - data.items.length };
}

/* ---------- carry-over report (kept for the day it was made) ---------- */
export function saveReport(r: CarryReport) {
  S.report = r;
  try { localStorage.setItem(REPORT_KEY, JSON.stringify(r)); } catch { /* only a note on screen */ }
}
export function loadReport(): CarryReport | null {
  if (S.report?.date === today()) return S.report;
  try {
    const r = JSON.parse(localStorage.getItem(REPORT_KEY) ?? "null");
    if (r?.date === today() && Array.isArray(r.pushed)) return (S.report = r);
  } catch { /* no report */ }
  return null;
}
