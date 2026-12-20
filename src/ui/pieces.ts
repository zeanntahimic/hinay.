// Building blocks the screens share. Each function returns HTML text.
// Buttons carry data-act="…"; main.ts listens for those clicks in one place.
// Rule: every value that came from the user goes through esc().

import { S, type Item } from "../state";
import { byDate, byId, cap, courses, dayPlan, fillPct, goalStats, goals, isBlocked, isGoal, level, levelWord, load, onDay, slots, type Slot } from "../schedule";
import { loadReport } from "../storage";
import { DOW, addDays, courseColor, diff, esc, fmtDay, fmtH, fmtRange, fmtTime, linkify, parse, plural, short, tm, today, ymd } from "../utils";

/* ---------- countdown strip ---------- */
export function strip() {
  const t = today();
  const soon = goals().filter((x) => x.date >= t && diff(t, x.date) <= 30)
    .sort((a, b) => byDate(a, b) || a.time.localeCompare(b.time)).slice(0, 8);
  const milestones = S.items.filter((x) => x.type === "milestone" && x.date >= t && diff(t, x.date) <= 120).sort(byDate);
  const all = [...soon, ...milestones];
  if (!all.length) return "";
  return '<div class="strip" aria-label="Days left">' + all.map((x) => {
    const n = diff(t, x.date);
    const tone = x.type === "milestone" ? "ms" : n <= 3 ? "hot" : n <= 7 ? "warm" : "";
    return `<button class="cd ${tone}" data-act="goday" data-date="${x.date}" title="${esc(x.title)}, ${fmtDay(x.date)}">`
      + `<b>${n === 0 ? "Today" : plural(n, "day")}</b><span>${esc(short(x.title, 26))}</span></button>`;
  }).join("") + "</div>";
}

/* ---------- courses ---------- */
export const courseBtn = (c: string) =>
  `<button type="button" class="course cbtn" style="--cc:${courseColor(c)}" data-act="course" data-course="${esc(c)}" title="See everything for ${esc(c)}">${esc(c)}</button>`;

export function subjectsRow() {
  const t = today(), all = courses();
  if (!all.length) return "";
  return '<section class="panel subjects-panel"><div class="eyebrow" style="margin-bottom:.45rem">Subjects</div><div class="subjects">' + all.map((c) => {
    const open = S.items.filter((i) => i.course === c && !i.done && isGoal(i) && i.date >= t).length;
    return `<button type="button" class="subj" style="--cc:${courseColor(c)}" data-act="course" data-course="${esc(c)}"><span class="sdot" aria-hidden="true"></span>${esc(c)}${open ? `<b>${open}</b>` : ""}</button>`;
  }).join("") + "</div></section>";
}

/* ---------- one item in a list ---------- */
interface RowOptions {
  showDate?: boolean;
  inGoal?: boolean; // listed under its exam, so don't repeat "for …"
  slot?: Slot;
  extra?: (i: Item) => string;
}
const GLYPHS: Partial<Record<Item["type"], string>> = { exam: "!", event: "•", block: "×", milestone: "★" };

export function itemRow(i: Item, opts: RowOptions = {}) {
  const { slot } = opts, parent = byId(i.parent), id = esc(i.id);
  const lead = i.type === "session" || i.type === "deadline"
    ? `<input type="checkbox" class="chk" data-act="toggle" data-id="${id}" ${i.done ? "checked" : ""} aria-label="Mark ${esc(i.title)} done">`
    : `<span class="glyph ${i.type}" aria-hidden="true">${GLYPHS[i.type] ?? ""}</span>`;

  const meta: string[] = [];
  if (opts.showDate) meta.push(fmtDay(i.date));
  if (slot?.start != null && slot.end != null && !opts.showDate) meta.push(`<span class="when">${fmtRange(slot.start, slot.end)}</span>`);
  else if (i.time) meta.push(`<span class="when">${fmtTime(i.time)}</span>`);
  if (i.type !== "block" && i.hours) meta.push(fmtH(i.hours));
  if (i.type === "exam") meta.push('<span class="pill exam">Exam</span>');
  if (i.type === "milestone") meta.push('<span class="pill ms">Milestone</span>');
  if (i.type === "deadline") meta.push('<span class="pill full">Due</span>');
  if (i.carryCount && !i.done) {
    const from = i.missed?.at(-1) ?? i.carriedFrom ?? i.date;
    meta.push(`<span class="pill carry">from ${DOW[parse(from).getDay()]}</span>`);
  }
  if (slot?.over && !i.done) meta.push(`<span class="pill over">${fmtH((slot.short ?? 0) / 60)} doesn't fit</span>`);
  if (i.course) meta.push(courseBtn(i.course));
  if (parent && !opts.inGoal) meta.push("for " + esc(short(parent.title, 30)));

  return `<li class="item${i.done ? " done" : ""}">${lead}<div><div class="ititle">${esc(i.title)}</div>`
    + `<div class="meta">${meta.join('<span aria-hidden="true">·</span>')}</div>`
    + (i.notes ? `<details class="desc"><summary>Details</summary><div class="notes">${linkify(i.notes)}</div></details>` : "")
    + (opts.extra?.(i) ?? "")
    + `</div><button class="edit" data-act="edit" data-id="${id}" aria-label="Edit ${esc(i.title)}">Edit</button></li>`;
}

/* ---------- a day from morning to night: classes, meals, tasks ---------- */
export function timeline(d: string) {
  const plan = dayPlan(d), slotOf = slots(d);
  const context = (start: number, end: number, title: string, cls = "") =>
    `<li class="item ctx ${cls}"><span class="tdot" aria-hidden="true"></span><div><div class="ititle">${esc(title)}</div><div class="meta"><span class="when">${fmtRange(start, end)}</span></div></div></li>`;
  const rows = [
    ...plan.classes.map((c) => ({ at: c.start, html: context(c.start, c.end, c.title + (c.makeup ? " (make-up)" : ""), "cls") })),
    ...plan.extras.map((x) => ({ at: x.start, html: context(x.start, x.end, x.title, x.rest ? "restrow" : "") })),
    // Busy markers go first. Things without a time go last.
    ...onDay(d).map((i) => ({ at: i.type === "block" ? -1 : tm(i.time) ?? slotOf[i.id]?.start ?? 1500, html: itemRow(i, { slot: slotOf[i.id] }) })),
  ];
  return rows.sort((a, b) => a.at - b.at).map((r) => r.html).join("");
}

/* ---------- seven glasses ---------- */
export function weekStrip(start: string) {
  let h = '<div class="week">';
  for (let k = 0; k < 7; k++) {
    const d = addDays(start, k), lv = level(d), date = parse(d), busy = isBlocked(d);
    h += `<button class="glass${d === today() ? " today" : ""}" data-act="goday" data-date="${d}" aria-label="${fmtDay(d)}: ${fmtH(load(d))} of ${fmtH(cap(d))} planned, ${levelWord(lv)}">`
      + `<span class="dn">${DOW[date.getDay()]}</span><span class="dd">${date.getDate()}</span>`
      + `<span class="vessel ${lv}${busy ? " block" : ""}"><span style="--fill:${fillPct(d)}%"></span></span>`
      + `<span class="hh">${busy ? "busy" : fmtH(load(d))}</span></button>`;
  }
  return h + "</div>";
}

/* ---------- an exam or deadline with its progress ---------- */
export function goalCard(g: Item) {
  const s = goalStats(g), n = diff(today(), g.date);
  const pct = s.hTot ? Math.round((s.hDone / s.hTot) * 100) : 0;
  return `<div class="goal"><div class="gtop"><div><div class="gt">${esc(g.title)}</div><div class="meta">`
    + (g.type === "exam" ? '<span class="pill exam">Exam</span>' : '<span class="pill full">Due</span>')
    + `<span>${fmtDay(g.date)}${g.time ? " · " + fmtTime(g.time) : ""}</span>${g.course ? courseBtn(g.course) : ""}</div></div>`
    + `<div class="countdown num">${n < 0 ? "Done" : n === 0 ? "Today" : n}<small>${n > 1 ? "days left" : n === 1 ? "day left" : ""}</small></div></div>`
    + (s.tot
      ? `<div class="bar2" aria-hidden="true"><span style="--p:${pct}%"></span></div><div class="meta"><span class="num">${s.tot - s.left} of ${s.tot} sessions done</span><span>${fmtH(s.hDone)} of ${fmtH(s.hTot)}</span></div>`
      : `<div class="meta">No study sessions yet. <button class="btn small ghost" data-act="plan" data-id="${esc(g.id)}">Plan sessions</button></div>`)
    + "</div>";
}

/* ---------- milestone countdown ---------- */
export function milestoneCard() {
  const t = today();
  const all = S.items.filter((x) => x.type === "milestone" && x.date >= t).sort(byDate);
  const m = all[0];
  if (!m) return "";
  const n = diff(t, m.date), weeks = Math.floor(n / 7), days = n % 7;
  const span = [weeks && plural(weeks, "week"), days && plural(days, "day")].filter(Boolean).join(", ");
  const left = goals().filter((g) => g.date >= t && g.date <= m.date && !g.done).length;

  // The bar runs from the start date (or the day it was added) to the milestone.
  const from = m.start ?? ymd(new Date(m.created));
  const total = diff(from, m.date);
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round((100 * (total - n)) / total))) : 0;

  const more = all.slice(1, 3).map((x) => `<span>${esc(short(x.title, 28))} in ${diff(t, x.date)} days</span>`).join("");
  return `<section class="mscard" data-act="goday" data-date="${m.date}" role="button" tabindex="0" aria-label="${esc(m.title)}, ${n} days left">`
    + `<div class="mstop"><div class="msnum"><b>${n === 0 ? "Today" : n}</b>${n === 0 ? "" : `<span>${n === 1 ? "day" : "days"}</span>`}</div>`
    + `<div class="msinfo"><div class="mstitle">${esc(m.title)}</div><div class="msmeta">${fmtDay(m.date)}${span ? " · " + span : ""}</div></div></div>`
    + `<div class="msbar" aria-hidden="true"><i style="width:${pct}%"></i></div>`
    + `<div class="msfoot">${n === 0 ? "You made it." : left ? left + (left === 1 ? " exam or deadline" : " exams and deadlines") + " left before then." : "Nothing left due before then."}</div>`
    + (more ? `<div class="msmore">${more}</div>` : "") + "</section>";
}

/* ---------- "On track" / "You're behind" ---------- */
export function accountability() {
  const t = today(), sessions = onDay(t).filter((i) => i.type === "session");
  const left = sessions.filter((i) => !i.done), carried = left.filter((i) => i.carryCount);

  let status = "On track.", cls = "";
  if (carried.length) { status = `You're ${plural(carried.length, "session")} behind.`; cls = "behind"; }
  else if (!sessions.length) { status = isBlocked(t) ? "Busy day. Nothing to study." : "Nothing planned today."; cls = "light"; }
  else if (!left.length) status = "All done for today.";

  const lines: string[] = [];
  let buttons = "";
  if (carried.length) lines.push(`Moved to today: ${carried.map((i) => esc(short(i.title, 40))).join(", ")}.`);
  for (const p of loadReport()?.pushed ?? []) {
    const it = byId(p.id);
    if (it && it.date === p.to) lines.push(`Moved ${esc(short(it.title, 36))} to ${DOW[parse(p.to).getDay()]} to make room.`);
  }
  const extra = carried.reduce((a, i) => a + i.hours, 0);
  if (extra > 0) lines.push(`Today is ${fmtH(extra)} longer to catch up.`);
  const over = load(t) - cap(t), tooMuch = over > 0.01 && !isBlocked(t);
  if (tooMuch) lines.push(`Today is over your hours by ${fmtH(over)}. Move or drop something.`);

  for (const g of goals().filter((x) => x.date >= t && diff(t, x.date) <= 14).sort(byDate).slice(0, 3)) {
    const s = goalStats(g), n = diff(t, g.date);
    lines.push(`<b>${esc(short(g.title, 32))}:</b> ${n === 0 ? "today" : plural(n, "day") + " left"}. ${s.tot ? `${s.left} of ${s.tot} sessions to go.` : "No sessions planned yet."}`);
  }
  const stuck = S.items.filter((i) => i.type === "session" && !i.done && i.date < t).length;
  if (stuck) lines.push(plural(stuck, "session") + " missed their exam window. See Left over below.");

  for (const i of carried.filter((x) => (x.carryCount ?? 0) >= 3)) {
    lines.push(`${esc(short(i.title, 40))} slipped ${i.carryCount} times. Split it or drop it?`);
    buttons += `<button class="btn small" data-act="split" data-id="${esc(i.id)}">Split ${esc(short(i.title, 18))}</button><button class="btn small ghost" data-act="drop" data-id="${esc(i.id)}">Drop it</button>`;
  }
  if (tooMuch) buttons += `<button class="btn small" data-act="lighten" data-date="${t}">Move extra to free days</button>`;

  return `<section class="acct ${cls}" aria-live="polite"><p class="st">${status}</p>${lines.map((l) => `<p>${l}</p>`).join("")}${buttons ? `<div class="row">${buttons}</div>` : ""}</section>`;
}

/* ---------- finished and slipped, last 7 days ---------- */
export function history() {
  let h = "";
  for (let k = 1; k <= 7; k++) {
    const d = addDays(today(), -k);
    const done = S.items.filter((i) => i.type === "session" && i.done && i.date === d).length;
    const slipped = S.items.filter((i) => i.missed?.includes(d)).length;
    if (done || slipped) h += `<li><span>${fmtDay(d)}</span><span class="num">${done} done${slipped ? `, ${slipped} slipped` : ""}</span></li>`;
  }
  return h ? `<ul class="hist">${h}</ul>` : '<p class="empty">Nothing yet. Finished and slipped sessions show up here.</p>';
}

