// Actions that move sessions around: carry-over, lighten a day, split a session.

import { S, render, type Item } from "./state";
import { byDate, byId, cap, dueOf, findFreeDay, isOver, latestDueFirst, onDay, propose } from "./schedule";
import { put, saveReport } from "./storage";
import { addDays, fmtDay, plural, tm, today, uid } from "./utils";
import { toast } from "./ui/sheet";

/** Unfinished sessions from past days move to the next day that has study time. */
export async function runCarry() {
  const t = today();
  const missed = S.items.filter((i) => i.type === "session" && !i.done && i.date < t).sort(byDate);

  let target = t;
  for (let k = 0; k < 14; k++) if (cap(addDays(t, k)) > 0) { target = addDays(t, k); break; }

  // Sessions whose exam has already passed stay where they are and show under "Left over".
  const carry = missed.filter((it) => { const due = dueOf(it); return !due || due > target; });
  if (!carry.length) return;
  for (const it of carry) {
    await put({
      ...it, date: target, time: "",
      carryCount: (it.carryCount ?? 0) + 1,
      missed: [...(it.missed ?? []), it.date],
      carriedFrom: it.carriedFrom || it.date,
    });
  }

  // If that made the day too full, push its other sessions later.
  const pushed: { id: string; to: string }[] = [];
  const carried = new Set(carry.map((i) => i.id));
  const others = onDay(target)
    .filter((i) => i.type === "session" && !i.done && !carried.has(i.id) && tm(i.time) == null)
    .sort(latestDueFirst);
  for (const o of others) {
    if (!isOver(target)) break;
    const to = findFreeDay(o.hours, { before: dueOf(o), exclude: target, from: addDays(target, 1) });
    if (to) { await put({ ...o, date: to }); pushed.push({ id: o.id, to }); }
  }
  saveReport({ date: t, pushed });
  render(); // the Today card shows this report
}

/** Move whatever doesn't fit on this day to days with room. */
export async function lightenDay(d: string) {
  const { moves } = propose([d]);
  if (!moves.length) { toast("Couldn't find room before the related exams. Shorten a session from its Edit button."); return; }
  for (const m of moves) {
    const it = byId(m.id);
    if (it) await put({ ...it, date: m.to, time: "" });
  }
  toast(`Moved ${plural(moves.length, "session")} off ${fmtDay(d)}.`);
}

export async function splitSession(it: Item) {
  const half = Math.max(0.25, Math.round((it.hours / 2) * 4) / 4), other = Math.max(0.25, it.hours - half);
  await put({ ...it, hours: half, title: it.title + " (part 1)", carryCount: 0 });
  const next = addDays(it.date, 1);
  const to = findFreeDay(other, { before: dueOf(it), exclude: it.date, from: next }) ?? next;
  await put({ id: uid(), type: "session", title: it.title + " (part 2)", course: it.course, date: to, hours: other, parent: it.parent, notes: it.notes });
  toast(`Split in two. Part 2 is on ${fmtDay(to)}.`);
}
