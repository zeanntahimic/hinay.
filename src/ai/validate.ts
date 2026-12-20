// Never trust what the AI returns. Everything is checked here against the real planner.
// What breaks a rule is left out and listed in `dropped`, so the student can see it.
// What is left is still only a suggestion: nothing is saved here.
//
// How the checks work: each accepted suggestion is added to a temporary copy of the planner,
// so the next one is checked against a day that is already a bit fuller. The planner is put
// back exactly as it was at the end.

import { S, type Item, type ItemType } from "../state";
import { byId, cap, childrenOf, dayPlan, dueOf, freeHours, goals, isBlocked, isGoal, load, onDay } from "../schedule";
import { addDays, fmtDay, fmtH, isDate, isTime, mins, pad, parse, tm, today, uid } from "../utils";
import { LIMITS, maxSessionHours, type Task } from "./prompts";
import { mentionsDate, mentionsItem, mentionsTime } from "./text-check";

export interface Suggestions {
  message: string;
  add: Item[]; // ready to save, with real ids
  update: { id: string; changes: Partial<Item>; reason: string }[];
  classChanges: Item[]; // "change" items, ready to save
  warnings: string[];
  questions: string[];
  dropped: { what: string; why: string }[];
}

type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === "object" && x !== null && !Array.isArray(x);
const line = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");
const longText = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const clock = (x: unknown) => {
  if (!isTime(x) || mins(x) >= 1440 || Number(x.split(":")[1]) > 59) return "";
  return x.split(":").map((n) => pad(Number(n))).join(":");
};
const EPS = 1e-9; // allowance for decimal rounding

/** A reply has to have the right overall shape, or all of it is refused. */
export function hasRightShape(raw: Loose) {
  return typeof raw.message === "string"
    && ["add", "update", "class_changes", "warnings", "questions"].every((k) => raw[k] === undefined || Array.isArray(raw[k]));
}

/** Add a note to existing notes without losing what is already there. */
const mergeNotes = (old: string, extra: string) => (!extra || old.includes(extra) ? old : extra.includes(old) ? extra : `${old}\n${extra}`).slice(0, 4000);

/** Apply a change to an item. A session that was behind keeps its whole history. */
export function applyChanges(it: Item, changes: Partial<Item>): Item {
  const out: Item = { ...it, ...changes };
  if (it.type !== "session" || !changes.date || changes.date === it.date) return out;
  if (it.date < today()) {
    out.carryCount = (it.carryCount ?? 0) + 1;
    out.missed = [...(it.missed ?? []), it.date];
    out.carriedFrom = it.carriedFrom ?? it.date;
  }
  const first = out.carriedFrom ?? out.missed?.[0];
  if (first && !out.notes.includes("Behind: first planned")) out.notes = mergeNotes(out.notes, `Behind: first planned ${first}`);
  return out;
}

export function checkSuggestions(raw: Loose, task: Task, pasted: string): Suggestions {
  const out: Suggestions = { message: line(raw.message, 400), add: [], update: [], classChanges: [], warnings: [], questions: [], dropped: [] };
  const drop = (what: string, why: string) => { out.dropped.push({ what: what || "Something without a name", why }); };
  const rows = (x: unknown, max: number) => {
    const all = Array.isArray(x) ? x : [];
    if (all.length > max) drop(`${all.length - max} more suggestions`, "there were too many at once");
    return all.slice(0, max).filter((y): y is Loose => { if (!isObject(y)) drop("", "it couldn't be read"); return isObject(y); });
  };
  const t = today(), text = pasted.trim();
  const saved = S.items;
  let hoursLeftOut = 0;

  // The temporary copy of the planner
  const draft = (items: Item[]) => { S.items = items; S.version++; };
  const draftAdd = (it: Item) => draft([...S.items, it]);

  /** Why a session can't be where it is in the draft, or "" if it can. Call before adding it. */
  const sessionProblem = (it: Item, old?: Item) => {
    if (it.date < t) return "that day has passed";
    if (isBlocked(it.date)) return `${fmtDay(it.date)} is a busy day`;
    const due = dueOf(it);
    if (due && it.date >= due) return "it would be on or after the due date";
    if (it.time) {
      const problem = timeProblem(it);
      if (problem) return problem;
    }
    const noLonger = old?.date === it.date && it.hours <= old.hours; // same day, same length: nothing gets fuller
    if (!noLonger && freeHours(it.date) + EPS < it.hours) { hoursLeftOut += it.hours; return `${fmtDay(it.date)} doesn't have ${fmtH(it.hours)} free`; }
    return "";
  };

  const timeProblem = (it: Item) => {
    const start = mins(it.time), end = start + Math.round(it.hours * 60), st = S.settings, plan = dayPlan(it.date);
    const now = new Date();
    if (it.date === t && start < now.getHours() * 60 + now.getMinutes()) return "that time has passed";
    const rest = [tm(st.restStart), tm(st.restEnd)];
    const restOff = S.items.some((x) => x.changeKind === "skiprest" && x.date === it.date);
    if (parse(it.date).getDay() === st.restDay && !restOff && rest[0] != null && rest[1] != null && start < rest[1] && end > rest[0]) return "it is in your protected rest";
    if (end > (tm(st.studyEnd) || 1440)) return "it ends after your study time";
    if (plan.windows.length && !plan.windows.some((w) => start >= w.start && end <= w.end)) return "that time isn't free";
    const clash = onDay(it.date).find((x) => {
      const s = tm(x.time);
      return s != null && x.id !== it.id && x.type !== "milestone" && start < (tm(x.end) ?? s + Math.max(30, x.hours * 60)) && end > s;
    });
    return clash ? `it is at the same time as ${clash.title}` : "";
  };

  /* ---------- classes first, because they change how much time a day has ---------- */
  const checkClassChange = (c: Loose) => {
    const cls = S.week.classes.find((x) => x.id === c.classId), what = `${c.kind === "makeup" ? "Make-up class" : "No class"}: ${cls?.title ?? "unknown class"}`;
    if (task.name !== "ask" && task.name !== "change") return drop(what, "you didn't ask for class changes");
    if (c.kind !== "cancel" && c.kind !== "makeup") return drop(what, "it isn't a kind of change Hinay knows");
    if (!cls) return drop(what, "that class isn't in your timetable");
    if (!isDate(c.date) || c.date < t) return drop(what, "the date is missing or has passed");
    if (!mentionsDate(text, c.date)) return drop(what, `your text doesn't mention ${fmtDay(c.date)}`);
    const base: Item = { id: uid(), type: "change", changeKind: c.kind, title: cls.title, course: "", date: c.date, time: "", hours: 0, done: false, parent: "", notes: "", created: Date.now() };
    if (c.kind === "cancel") {
      if (cls.day !== parse(c.date).getDay()) return drop(what, `it doesn't meet on ${fmtDay(c.date)}`);
      if (S.items.some((x) => x.changeKind === "cancel" && x.ref === cls.id && x.date === c.date)) return drop(what, "it is already cancelled");
      Object.assign(base, { ref: cls.id, title: "No class: " + cls.title });
    } else {
      const time = clock(c.time), end = clock(c.end);
      if (!time || !end || mins(end) <= mins(time)) {
        out.questions.push(`Confirm the time of the make-up ${cls.title} on ${fmtDay(c.date)}`);
        return drop(what, "the start or end time is missing");
      }
      Object.assign(base, { time, end });
    }
    out.classChanges.push(base);
    draftAdd(base);
  };

  /* ---------- changes to things already in the planner ---------- */
  /** Gives "" when accepted, or the reason when not. */
  const tryUpdate = (u: Loose): string => {
    const it = byId(typeof u.id === "string" ? u.id : undefined);
    if (!it || it.type === "change" || it.type === "block") return "it isn't in your plan";
    if (it.done) return "it is already done";
    if (out.update.some((x) => x.id === it.id)) return "it was suggested twice";
    if (task.name === "plan") return "you only asked for new sessions";
    if (task.name === "rebalance" && it.type !== "session") return "exams and deadlines don't move here";
    const want = isObject(u.changes) ? u.changes : {}, changes: Partial<Item> = {};

    if (want.date !== undefined && want.date !== it.date) {
      if (!isDate(want.date) || want.date < t) return "the new date isn't valid or has passed";
      changes.date = want.date;
    }
    const time = clock(want.time);
    if (time && time !== it.time && task.name !== "rebalance") changes.time = time;

    if (it.type !== "session") {
      // Exams, deadlines, events and milestones only change when the student's own words say so.
      const onlyOne = isGoal(it) && goals().filter((g) => g.type === it.type && g.date >= t).length === 1 && new RegExp(`\\b${it.type}`, "i").test(text);
      const inSubject = task.name === "ask" && !!task.course && task.course === it.course;
      if ((changes.date || changes.time) && !(mentionsItem(text, it) || onlyOne || inSubject)) return "your text doesn't say it moved";
      if (changes.date && !mentionsDate(text, changes.date)) return `your text doesn't mention ${fmtDay(changes.date)}`;
      if (changes.time && !mentionsTime(text, changes.time)) {
        delete changes.time;
        out.questions.push(`Confirm the new time of ${it.title}`);
      }
      if (changes.time) changes.end = clock(want.end) > changes.time && mentionsTime(text, clock(want.end)) ? clock(want.end) : "";
    } else {
      if (task.name === "rebalance" && changes.date && changes.date > addDays(t, LIMITS.rebalanceDays - 1)) return "it is past the next two weeks";
      const hours = Number(want.hours);
      if (want.hours !== undefined && task.name !== "rebalance" && hours >= 0.25) changes.hours = Math.min(maxSessionHours(), Math.round(hours * 4) / 4);
      if (changes.hours === it.hours) delete changes.hours;
      // A moved session gets a new slot, unless a new time came with it.
      if (changes.date && !changes.time) changes.time = "";
      if (changes.date || changes.time || changes.hours) changes.end = "";
    }
    if (task.name !== "rebalance") {
      const notes = mergeNotes(it.notes, longText(want.notes, 1000));
      if (notes !== it.notes) changes.notes = notes;
      const title = line(want.title, 140);
      if (title && title !== it.title && it.type === "session") changes.title = title;
    }
    if (!Object.keys(changes).length) return "there was nothing Hinay can change";

    const next = applyChanges(it, changes), moved = changes.date || changes.time || changes.hours;
    if (it.type === "session" && moved) {
      const before = S.items;
      draft(before.filter((x) => x.id !== it.id)); // so it doesn't compete with its old self
      const problem = sessionProblem(next, it);
      draft(before);
      if (problem) return problem;
    }
    draft(S.items.map((x) => (x.id === it.id ? next : x)));
    out.update.push({ id: it.id, changes, reason: line(u.reason, 100) });
    return "";
  };

  const checkUpdates = (list: Loose[]) => {
    // One move can make room for another, so try again while that helps.
    let waiting = list, reasons: string[] = [], before: number;
    do {
      before = waiting.length;
      const hours = hoursLeftOut, results = waiting.map((u) => ({ u, why: tryUpdate(u) })).filter((r) => r.why);
      waiting = results.map((r) => r.u);
      reasons = results.map((r) => r.why);
      if (waiting.length && waiting.length < before) hoursLeftOut = hours; // these get another try, so don't count them yet
    } while (waiting.length && waiting.length < before);
    waiting.forEach((u, k) => drop(byId(u.id as string)?.title ?? line(u.id, 40), reasons[k]));
  };

  /* ---------- new things ---------- */
  const newIds: Record<string, string> = {}; // "new:0" -> the real id of that new exam

  const checkNewGoal = (a: Loose, index: number) => {
    const title = line(a.title, 140), type = a.type as ItemType, course = line(a.course, 40) || (task.name === "ask" ? task.course ?? "" : "");
    if (task.name !== "ask") return drop(title, "you didn't ask for new exams or events");
    if (!title) return drop("", "it has no name");
    if (!isDate(a.date)) { out.questions.push(`Confirm the date of ${title}`); return drop(title, "it has no clear date"); }
    if (a.date < t) return drop(title, "its date has passed");

    const same = (g: Item) => {
      const numbers = (s: string) => (s.match(/\d+/g) ?? []).join(), key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      return g.type === type && key(g.course) === key(course) && numbers(g.title) === numbers(title);
    };
    const twin = S.items.find((g) => same(g) && g.date === a.date);
    if (twin) { newIds[`new:${index}`] = twin.id; return drop(title, "it is already in your plan"); }

    const it: Item = { id: uid(), type, title, course, date: a.date, time: "", hours: 0, done: false, parent: "", notes: longText(a.notes, 2000), created: Date.now() + index };
    if (a.tentative === true) it.tentative = true;
    if (!mentionsDate(text, it.date)) { it.tentative = true; out.questions.push(`Confirm the date of ${title}`); }
    const time = clock(a.time), end = clock(a.end);
    if (time && mentionsTime(text, time)) {
      it.time = time;
      if (end > time && mentionsTime(text, end)) it.end = end;
    } else if (type === "exam" || time) {
      out.questions.push(`Confirm the time of ${title}`);
    }
    if (type === "event") {
      const length = it.end ? (mins(it.end) - mins(it.time)) / 60 : Number(a.hours);
      it.hours = length > 0 ? Math.min(12, Math.round(length * 4) / 4) : 0;
    }
    if (isBlocked(it.date)) out.warnings.push(`${title} is on ${fmtDay(it.date)}, which you marked as busy.`);
    const clash = goals().find((g) => g.date === it.date && !g.done && isGoal(it));
    if (clash) out.warnings.push(`${title} is on the same day as ${clash.title} (${fmtDay(it.date)}).`);
    newIds[`new:${index}`] = it.id;
    out.add.push(it);
    draftAdd(it);
  };

  const checkNewSession = (a: Loose, index: number) => {
    const title = line(a.title, 140);
    if (task.name !== "ask" && task.name !== "plan") return drop(title, "you didn't ask for new sessions");
    if (!title) return drop("", "it has no name");
    if (!isDate(a.date)) return drop(title, "its date isn't valid");
    const wanted = typeof a.parent === "string" ? a.parent : "";
    const parent = byId(task.name === "plan" ? task.itemId : newIds[wanted] ?? wanted);
    if (wanted && (!parent || !isGoal(parent))) return drop(title, "the exam or deadline it belongs to isn't there");
    if (task.name === "plan" && task.start && a.date < task.start) return drop(title, "it is before your start date");
    const hours = typeof a.hours === "number" && a.hours > 0 ? Math.round(a.hours * 4) / 4 : 0;
    if (hours < 0.25) return drop(title, "its length isn't valid");
    if (hours > maxSessionHours()) return drop(title, `it is longer than one study block (${fmtH(maxSessionHours())})`);
    const it: Item = {
      id: uid(), type: "session", title, course: parent?.course || line(a.course, 40), date: a.date, time: clock(a.time), hours,
      done: false, parent: parent?.id ?? "", notes: longText(a.notes, 1000), created: Date.now() + index,
    };
    const problem = sessionProblem(it);
    if (problem) return drop(title, problem);
    out.add.push(it);
    draftAdd(it);
  };

  try {
    rows(raw.class_changes, 20).forEach(checkClassChange);
    checkUpdates(rows(raw.update, task.name === "rebalance" ? 6 : 40));

    const adds = rows(raw.add, 80).map((a, index) => ({ a, index }));
    for (const { a } of adds) if (!["exam", "deadline", "session", "event", "milestone"].includes(a.type as string)) drop(line(a.title, 140), "it isn't a kind of item Hinay knows");
    for (const { a, index } of adds) if (["exam", "deadline", "event", "milestone"].includes(a.type as string)) checkNewGoal(a, index);
    for (const { a, index } of adds) if (a.type === "session") checkNewSession(a, index);

    /* ---------- warnings that don't depend on the AI remembering them ---------- */
    if (hoursLeftOut) out.warnings.unshift(`${fmtH(hoursLeftOut)} of study doesn't fit your free time, so it was left out. Think about what to shorten or move.`);
    for (const u of out.update.filter((x) => x.changes.date)) {
      const goal = byId(u.id);
      const late = goal && isGoal(goal) ? childrenOf(goal.id).filter((k) => !k.done && k.date >= goal.date).length : 0;
      if (goal && late) out.warnings.push(`${late} study ${late === 1 ? "session is" : "sessions are"} now on or after ${goal.title}.`);
    }
    const days = new Set([...out.add, ...out.classChanges].filter((i) => i.type === "event" || i.type === "change").map((i) => i.date));
    for (const d of days) if (load(d) > cap(d) + EPS) out.warnings.push(`${fmtDay(d)} is now over your hours by ${fmtH(load(d) - cap(d))}.`);
  } finally {
    S.items = saved;
    S.version++;
  }

  // Add the AI's own warnings and questions, skipping questions we already ask.
  const texts = (x: unknown) => (Array.isArray(x) ? x.map((y) => line(y, 200)).filter(Boolean) : []);
  out.warnings = [...new Set([...out.warnings, ...texts(raw.warnings)])].slice(0, 10);
  const ours = [...new Set(out.questions)];
  const alreadyAsked = (q: string) => ["time", "date"].some((word) => {
    const same = ours.filter((o) => o.startsWith(`Confirm the ${word} of`) || o.startsWith(`Confirm the new ${word} of`));
    return new RegExp(`\\b${word}\\b`, "i").test(q) && (same.length === 1 || same.some((o) => q.includes(o.split(" of ")[1])));
  });
  out.questions = [...new Set([...ours, ...texts(raw.questions).filter((q) => !alreadyAsked(q))])].slice(0, 10);
  return out;
}
