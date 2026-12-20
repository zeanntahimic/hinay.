// The thinking part of Hinay: how many hours each day really has, how full it is,
// what time each session lands on, and where a session could move.
// Nothing in this file changes data or touches the page.

import { S, type Item } from "./state";
import { addDays, isDate, mins, parse, tm, today } from "./utils";

/** Tiny allowance so 1.5 + 1.5 hours still "fits" in 3 hours despite decimal rounding. */
const EPS = 1e-9;

/* ---------- looking up items ---------- */
export const byId = (id: string | undefined) => (id ? S.items.find((i) => i.id === id) : undefined);
export const onDay = (d: string) => S.items.filter((i) => i.date === d && i.type !== "change");
export const changesOn = (d: string) => S.items.filter((i) => i.date === d && i.type === "change");
export const isBlocked = (d: string) => S.items.some((i) => i.type === "block" && i.date === d);
export const isGoal = (i: Item) => i.type === "exam" || i.type === "deadline";
export const goals = () => S.items.filter(isGoal);
export const byDate = (a: Item, b: Item) => a.date.localeCompare(b.date);
export const upcomingGoals = () => goals().filter((g) => g.date >= today()).sort(byDate);
export const childrenOf = (id: string) => S.items.filter((i) => i.parent === id && i.type === "session").sort(byDate);
/** The date of the exam or deadline a session belongs to, if any. */
export const dueOf = (it: Item) => byId(it.parent)?.date ?? null;
export const courses = () => [...new Set(S.items.map((i) => i.course).filter(Boolean))].sort();

export function goalStats(g: Item) {
  const kids = childrenOf(g.id);
  const sum = (list: Item[]) => list.reduce((a, k) => a + k.hours, 0);
  return {
    tot: kids.length,
    left: kids.filter((k) => !k.done).length,
    hTot: sum(kids),
    hDone: sum(kids.filter((k) => k.done)),
  };
}

/* ---------- one day: classes, free windows, study hours ---------- */
type Span = [start: number, end: number]; // minutes since midnight

export interface DayPlan {
  classes: { title: string; start: number; end: number; makeup?: boolean }[];
  /** Free time. "study" windows count as study hours; "review" is a gap between classes. */
  windows: { start: number; end: number; kind: "study" | "review" }[];
  /** Meals, travel and rest, shown on the timeline. */
  extras: { start: number; end: number; title: string; rest?: boolean }[];
  /** Study minutes the day has, with pomodoro rests already taken out. */
  cap: number;
}

/** Cut the time from a to b out of a list of spans. */
function subtract(spans: Span[], a: number, b: number): Span[] {
  return spans.flatMap(([s, e]): Span[] => {
    if (b <= s || a >= e) return [[s, e]];
    const left: Span[] = [];
    if (a > s) left.push([s, a]);
    if (b < e) left.push([b, e]);
    return left;
  });
}

/** Real study minutes inside a window, after the rest that follows each study block. */
function studyMins(length: number) {
  const study = S.settings.pomoStudy || 90, rest = S.settings.pomoRest || 30;
  return Math.floor(length / (study + rest)) * study + Math.min(length % (study + rest), study);
}

/** Going home between 4 PM and 7 PM takes longer. */
function commuteAt(t: number) {
  return t >= 960 && t <= 1140 ? S.settings.rushCommute || 40 : S.settings.commute || 30;
}

function buildDayPlan(d: string): DayPlan {
  const st = S.settings, wd = parse(d).getDay(), isWeekend = wd === 0 || wd === 6;
  const out: DayPlan = { classes: [], windows: [], extras: [], cap: 0 };
  const { classes, windows, extras } = out;

  if (isBlocked(d)) return out;
  // No timetable yet: fall back to a flat number of hours.
  if (!S.week.classes.length) {
    out.cap = ((isWeekend ? st.weekend : st.weekday) || 0) * 60;
    return out;
  }

  // Today's classes = the weekly ones, minus cancelled, plus make-up classes.
  const changes = changesOn(d);
  for (const c of S.week.classes) {
    const cancelled = changes.some((x) => x.changeKind === "cancel" && x.ref === c.id);
    if (c.day === wd && !cancelled) classes.push({ title: c.title, start: mins(c.start), end: mins(c.end) });
  }
  for (const x of changes) {
    const s = tm(x.time), e = tm(x.end);
    if (x.changeKind === "makeup" && s != null && e != null) classes.push({ title: x.title, start: s, end: e, makeup: true });
  }
  classes.sort((a, b) => a.start - b.start);

  const dayEnd = tm(st.studyEnd) || 1440, lunch = st.lunch || 30;
  const wake = tm(S.week.wake[wd]);
  const restStart = tm(st.restStart), restEnd = tm(st.restEnd);
  const hasRest = wd === st.restDay && !changes.some((x) => x.changeKind === "skiprest");

  // The long free stretch of the day, with protected rest cut out of it.
  const addStudyTime = (spans: Span[]) => {
    if (hasRest && restStart != null && restEnd != null) {
      spans = subtract(spans, restStart, restEnd);
      extras.push({ start: restStart, end: restEnd, title: "Sunday rest (protected)", rest: true });
    }
    for (const [start, end] of spans) if (end - start >= 30) windows.push({ start, end, kind: "study" });
  };

  if (!classes.length) {
    // A day at home.
    const weekendStart = tm(st.weekendStart) || 810;
    const start = isWeekend || wake == null ? weekendStart : wake + 60;
    let spans: Span[] = [[start, dayEnd]];
    const dinner = tm(st.dinner);
    if (dinner != null) {
      const dinnerEnd = dinner + (st.dinnerLen || 60);
      spans = subtract(spans, dinner, dinnerEnd);
      extras.push({ start: dinner, end: dinnerEnd, title: "Cook and eat dinner" });
    }
    addStudyTime(spans);
  } else {
    const first = classes[0], last = classes[classes.length - 1];
    // Before the first class, if you are up early enough for at least an hour.
    if (wake != null) {
      const needLunch = first.start >= 720;
      const start = wake + 60, leave = first.start - commuteAt(first.start) - (needLunch ? lunch : 0);
      if (leave - start >= 60) {
        windows.push({ start, end: leave, kind: "study" });
        if (needLunch) extras.push({ start: leave, end: leave + lunch, title: "Lunch, then head to class" });
      }
    }
    // Gaps between classes: go home if the gap is long enough, otherwise review on campus.
    const commute = st.commute || 30;
    for (let k = 0; k < classes.length - 1; k++) {
      const a = classes[k], b = classes[k + 1], gap = b.start - a.end;
      if (gap >= 2 * commute + 60) {
        let s = a.end + commute, e = b.start - commute;
        if (a.end >= 690) {
          extras.push({ start: s, end: s + lunch, title: "Home, lunch" });
          s += lunch;
        } else if (e > 720 && s < 720) {
          extras.push({ start: e - lunch, end: e, title: "Lunch, then head to class" });
          e -= lunch;
        }
        if (e - s >= 30) windows.push({ start: s, end: e, kind: "review" });
      } else if (gap >= 30) {
        windows.push({ start: a.end, end: b.start, kind: "review" });
      }
    }
    // After the last class.
    const home = last.end + commuteAt(last.end), ready = home + (st.cookEat || 75);
    extras.push({ start: home, end: ready, title: "Home, cook, eat, rest" });
    addStudyTime([[ready, dayEnd]]);
  }

  out.cap = windows.filter((w) => w.kind === "study").reduce((t, w) => t + studyMins(w.end - w.start), 0);
  return out;
}

// Day plans are asked for many times per redraw, so keep them until the data changes.
let cache = new Map<string, DayPlan>(), cacheVersion = -1;
export function dayPlan(d: string): DayPlan {
  if (cacheVersion !== S.version) { cache = new Map(); cacheVersion = S.version; }
  let p = cache.get(d);
  if (!p) { p = buildDayPlan(d); cache.set(d, p); }
  return p;
}

/* ---------- how full is the glass? ---------- */
export type Level = "free" | "light" | "full" | "heavy";

/** Study hours the day has. */
export const cap = (d: string) => dayPlan(d).cap / 60;

/** Study hours still open on a day. For today, only the time that is left. Negative = over-full. */
export function freeHours(d: string, now = new Date()) {
  const free = cap(d) - load(d), windows = dayPlan(d).windows.filter((w) => w.kind === "study");
  if (d !== today() || !windows.length) return free;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const left = windows.reduce((t, w) => t + studyMins(Math.max(0, w.end - Math.max(w.start, nowMins))), 0) / 60;
  return Math.min(free, left);
}

/** Planned hours. Things done in a gap between classes don't use up study time. */
export function load(d: string) {
  const inGap = (i: Item) => {
    const t = tm(i.time);
    return t != null && dayPlan(d).windows.some((w) => w.kind === "review" && t >= w.start && t < w.end);
  };
  return onDay(d)
    .filter((i) => (i.type === "session" || i.type === "event") && !inGap(i))
    .reduce((a, i) => a + i.hours, 0);
}

export function level(d: string): Level {
  const l = load(d), c = cap(d);
  if (l <= 0) return "free";
  if (c <= 0) return "heavy";
  return l / c <= 0.75 ? "light" : l / c <= 1.001 ? "full" : "heavy";
}
export const levelWord = (lv: Level) => ({ free: "Free", light: "Light", full: "Full", heavy: "Too much" })[lv];

export function fillPct(d: string) {
  const l = load(d), c = cap(d);
  if (l <= 0) return 0;
  return c <= 0 ? 100 : Math.min(100, Math.round((l / c) * 100));
}

/** True when more is planned than the day can hold. */
export const isOver = (d: string) => load(d) > cap(d) + EPS;

/* ---------- time slots ---------- */
export interface Slot {
  start: number | null;
  end: number | null;
  over?: boolean; // it did not fully fit
  short?: number; // minutes that did not fit
}

/** Items with a set time keep it. The rest fill the study windows in pomodoro blocks. */
export function slots(d: string): Record<string, Slot> {
  const study = S.settings.pomoStudy || 90, rest = S.settings.pomoRest || 30;
  const out: Record<string, Slot> = {};
  const items = onDay(d).filter((i) => i.type === "session" || i.type === "event");

  let blocks: Span[] = [];
  for (const w of dayPlan(d).windows) {
    if (w.kind !== "study") continue;
    for (let t = w.start; t < w.end; ) {
      const end = Math.min(t + study, w.end);
      blocks.push([t, end]);
      t = end + rest;
    }
  }
  for (const i of items) {
    const s = tm(i.time);
    if (s == null) continue;
    const e = tm(i.end);
    const end = e != null && e > s ? e : s + Math.round(i.hours * 60);
    out[i.id] = { start: s, end };
    blocks = subtract(blocks, s, end);
  }
  blocks = blocks.filter(([s, e]) => e - s >= 15).sort((a, b) => a[0] - b[0]);

  // Carried-over sessions go first, then the oldest.
  const flexible = items.filter((i) => tm(i.time) == null).sort((a, b) =>
    Number((b.carryCount ?? 0) > 0) - Number((a.carryCount ?? 0) > 0) || a.created - b.created || a.title.localeCompare(b.title));
  for (const i of flexible) {
    let need = Math.round(i.hours * 60);
    if (need <= 0) continue;
    let start: number | null = null, end: number | null = null;
    while (need > 0 && blocks.length) {
      const b = blocks[0], use = Math.min(need, b[1] - b[0]);
      start ??= b[0];
      end = b[0] + use;
      b[0] += use;
      need -= use;
      if (b[1] - b[0] < 15) blocks.shift();
    }
    out[i.id] = { start, end, over: need > 0, short: need };
  }
  return out;
}

/* ---------- where could a session move? ---------- */
interface FindOptions {
  from?: string;
  before?: string | null; // must land before this date (an exam, for example)
  exclude?: string;
  loadOf?: (d: string) => number; // lets propose() count moves it has only suggested so far
}

/** The first day with enough room, looking up to 4 weeks ahead. */
export function findFreeDay(hours: number, { from = today(), before, exclude, loadOf = load }: FindOptions = {}) {
  const end = before && isDate(before) ? addDays(before, -1) : addDays(from, 28);
  for (let d = from; d <= end; d = addDays(d, 1)) {
    if (d !== exclude && cap(d) - loadOf(d) >= hours - EPS) return d;
  }
  return null;
}

export interface Move { id: string; from: string; to: string }
export interface Proposal {
  moves: Move[]; // should move
  stuck: string[]; // should move, but there is no room
  pulls: Move[]; // could be done earlier
}

/**
 * Work out what to move after a change on these dates.
 * mustMove: sessions that have to move whatever happens (their exam is now earlier).
 */
export function propose(dates: string[], mustMove: { id: string; before: string }[] = []): Proposal {
  const out: Proposal = { moves: [], stuck: [], pulls: [] };
  const handled = new Set<string>();
  const delta: Record<string, number> = {}; // hours added to each day by the suggestions so far
  const loadOf = (d: string) => load(d) + (delta[d] ?? 0);

  const suggest = (it: Item, to: string | null) => {
    handled.add(it.id);
    if (!to) { out.stuck.push(it.id); return; }
    out.moves.push({ id: it.id, from: it.date, to });
    delta[it.date] = (delta[it.date] ?? 0) - it.hours;
    delta[to] = (delta[to] ?? 0) + it.hours;
  };

  for (const m of mustMove) {
    const it = byId(m.id);
    if (it) suggest(it, findFreeDay(it.hours, { before: m.before, exclude: it.date, loadOf }));
  }

  for (const d of dates) {
    // Too full: move flexible sessions first, and the ones due latest first.
    const candidates = onDay(d)
      .filter((i) => i.type === "session" && !i.done && !handled.has(i.id))
      .sort((a, b) => Number(tm(a.time) != null) - Number(tm(b.time) != null) || latestDueFirst(a, b));
    for (const it of candidates) {
      if (loadOf(d) <= cap(d) + EPS) break;
      const opts = { before: dueOf(it), exclude: d, loadOf };
      const later = addDays(d, 1) > today() ? addDays(d, 1) : today();
      suggest(it, findFreeDay(it.hours, { ...opts, from: later }) ?? findFreeDay(it.hours, opts));
    }
  }

  for (const d of dates) {
    // Room to spare: offer up to 3 later sessions that could come earlier.
    let room = cap(d) - loadOf(d);
    if (d < today() || room < 1) continue;
    const candidates = S.items.filter((i) => {
      const due = dueOf(i);
      return i.type === "session" && !i.done && i.date > d && !handled.has(i.id) && tm(i.time) == null && (!due || due > d);
    }).sort(byDate);
    for (const it of candidates) {
      if (it.hours > room) continue;
      out.pulls.push({ id: it.id, from: it.date, to: d });
      handled.add(it.id);
      room -= it.hours;
      if (room < 0.5 || out.pulls.length >= 3) break;
    }
  }
  return out;
}

/** Sort order: no due date first, then the latest due date. These are the safest to move. */
export const latestDueFirst = (a: Item, b: Item) => (dueOf(b) ?? "9999").localeCompare(dueOf(a) ?? "9999");
