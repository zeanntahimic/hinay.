// The three screens: Today, Calendar and Tasks. Each returns the HTML for #view.

import { S, type Item } from "../state";
import { byDate, byId, cap, changesOn, childrenOf, dayPlan, fillPct, goals, isBlocked, isGoal, level, levelWord, load, onDay, upcomingGoals } from "../schedule";
import { $, MONTHS, addDays, courseColor, diff, esc, firstOfMonth, fmtDay, fmtH, fmtTime, linkify, parse, relDay, today, ymd } from "../utils";
import { accountability, goalCard, history, itemRow, milestoneCard, strip, subjectsRow, timeline, weekStrip } from "./pieces";

export function drawView() {
  document.querySelectorAll<HTMLElement>("nav.tabs a").forEach((a) => a.setAttribute("aria-current", a.dataset.v === S.view ? "page" : "false"));
  $("#view").innerHTML = S.view === "calendar" ? viewCalendar() : S.view === "tasks" ? viewTasks() : viewToday();
}

/* ---------- Today ---------- */
function viewToday() {
  const t = today(), hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const title = `<div class="eyebrow">${fmtDay(t)}</div><h1>${hello}${S.settings.name ? ", " + esc(S.settings.name) : ""}.</h1>`;

  if (!S.items.length) {
    return title + '<p class="lede">Nothing planned yet. Add your first exam or deadline, and Hinay will help you spread the work out.</p>'
      + '<div class="row" style="margin-top:1rem"><button class="btn primary" data-act="plan">Plan study time</button><button class="btn" data-act="add">Add a task</button><button class="btn ghost" data-act="import">Import my data</button></div>';
  }

  const checkable = (i: Item) => i.type === "session" || i.type === "deadline";
  const list = onDay(t).filter(checkable);
  const leftOver = S.items.filter((i) => checkable(i) && !i.done && i.date < t).sort(byDate);
  const upcoming = upcomingGoals().slice(0, 4);

  return strip() + title
    + `<div class="grid2" style="margin-top:1rem"><div class="stack">${milestoneCard()}${accountability()}`
    + `<section class="panel"><div class="phead"><h2>Today's checklist</h2><span class="prog">${list.length ? `${list.filter((i) => i.done).length} of ${list.length} done` : ""}</span></div>`
    + `<ul class="items">${dayIsEmpty(t) ? '<li class="empty">Nothing here. Tap + to add something, or enjoy the space.</li>' : timeline(t)}</ul>`
    + `<div class="row" style="margin-top:.7rem"><button class="btn small" data-act="change" data-date="${t}">Schedule change</button><button class="btn small ghost" data-act="add" data-date="${t}">Add to today</button></div></section>`
    + (leftOver.length
      ? `<section class="panel"><div class="phead"><h2>Left over</h2></div><p class="lede" style="font-size:.9rem;margin-bottom:.4rem">These couldn't carry over because their exam or due date has passed. Mark them done or let them go.</p><ul class="items">`
        + leftOver.map((i) => itemRow(i, { showDate: true, extra: (x) => `<div class="row" style="margin-top:.4rem"><button class="btn small ghost" data-act="drop" data-id="${esc(x.id)}">Let it go</button></div>` })).join("") + "</ul></section>"
      : "")
    + '<div class="swamp"><p><b>Feeling swamped?</b> Breathe for a minute, see the one next thing, and lighten your week.</p><button class="btn primary" data-act="calm">Help me slow down</button></div>'
    + `</div><div class="stack"><section class="panel"><div class="phead"><h2>Next 7 days</h2><a class="btn small ghost" href="#calendar">Calendar</a></div>${weekStrip(t)}`
    + '<p class="lede" style="font-size:.82rem;margin-top:.6rem">Each glass fills with the hours you planned against the study hours your schedule leaves you. Orange means full, red means too much.</p></section>'
    + `<section class="panel"><div class="phead"><h2>Coming up</h2><button class="btn small" data-act="plan">Plan study time</button></div>${upcoming.map(goalCard).join("") || '<p class="empty">No upcoming exams or deadlines.</p>'}</section></div></div>`;
}

const dayIsEmpty = (d: string) => !onDay(d).length && !dayPlan(d).classes.length;

/* ---------- Calendar ---------- */
const DAY_ORDER: Record<Item["type"], number> = { block: 0, exam: 1, deadline: 2, milestone: 2.5, event: 3, session: 4, change: 5 };
const dayOrder = (a: Item, b: Item) =>
  DAY_ORDER[a.type] - DAY_ORDER[b.type] || (a.time || "99").localeCompare(b.time || "99") || a.title.localeCompare(b.title);

function viewCalendar() {
  const month = (S.month ??= firstOfMonth(today())), sel = (S.sel ??= today());
  const y = month.getFullYear(), m = month.getMonth();
  const offset = (month.getDay() + 6) % 7; // the grid starts on Monday
  const start = ymd(new Date(y, m, 1 - offset));
  const cells = Math.ceil((offset + new Date(y, m + 1, 0).getDate()) / 7) * 7;

  let grid = '<div class="cal">' + ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div class="dow">${d}</div>`).join("");
  for (let k = 0; k < cells; k++) grid += calendarCell(addDays(start, k), m, sel);
  grid += "</div>";

  return strip()
    + `<div class="grid2"><section class="panel"><div class="calhead"><h2>${MONTHS[m]} ${y}</h2><button class="btn small" data-act="mprev" aria-label="Previous month">‹</button><button class="btn small" data-act="mtoday">Today</button><button class="btn small" data-act="mnext" aria-label="Next month">›</button></div>${grid}`
    + '<div class="legend"><span><i style="background:var(--tide)"></i>Room to spare</span><span><i style="background:var(--tide-full)"></i>Full</span><span><i style="background:var(--tide-hot)"></i>Too much</span><span><i style="background:var(--raise);border:1px solid var(--line)"></i>Busy day</span></div></section>'
    + `<section class="panel" id="daypanel">${dayPanel(sel)}</section></div>`;
}

function calendarCell(d: string, month: number, sel: string) {
  const date = parse(d), lv = level(d), items = onDay(d).sort(dayOrder), shown = items.filter((i) => i.type !== "block");
  const has = (type: Item["type"]) => items.find((i) => i.type === type);
  const milestone = has("milestone");
  const flag = has("exam") ? '<span class="flag" title="Exam"><b class="fl">EXAM</b><b class="fs">!</b></span>'
    : has("deadline") ? '<span class="flag due" title="Deadline"><b class="fl">DUE</b><b class="fs">!</b></span>'
    : milestone ? `<span class="flag ms" title="${esc(milestone.title)}"><b class="fl">★</b><b class="fs">★</b></span>` : "";
  const cls = ["cell", lv, date.getMonth() !== month && "out", d === today() && "today", d === sel && "sel", isBlocked(d) && "block"].filter(Boolean).join(" ");
  return `<button class="${cls}" style="--fill:${fillPct(d)}%" data-act="sel" data-date="${d}" aria-pressed="${d === sel}" aria-label="${fmtDay(d)}, ${shown.length} items, ${levelWord(lv)}">`
    + `<span class="n"><span>${date.getDate()}</span>${flag}</span>`
    + `<span class="chips">${shown.slice(0, 3).map((i) => `<span class="chip${i.done ? " done" : ""}" style="--cc:${courseColor(i.course)}" title="${esc(i.title)}">${esc(i.title)}</span>`).join("")}${shown.length > 3 ? `<span class="more">+${shown.length - 3} more</span>` : ""}</span>`
    + `<span class="dots">${shown.slice(0, 5).map((i) => `<i style="--cc:${courseColor(i.course)}"></i>`).join("")}</span></button>`;
}

function dayPanel(d: string) {
  const lv = level(d), busy = isBlocked(d), changes = changesOn(d);
  return `<div class="phead"><div><div class="eyebrow">${relDay(d)}</div><h2 style="font-size:1.35rem;margin-top:.25rem">${fmtDay(d)}</h2></div><span class="pill ${lv}">${busy ? "Busy" : `${fmtH(load(d))} of ${fmtH(cap(d))} · ${levelWord(lv)}`}</span></div>`
    + (changes.length ? `<div class="callout" style="margin-bottom:.6rem">${changes.map((x) => `${esc(changeLabel(x))} <button class="btn small ghost" data-act="undochange" data-id="${esc(x.id)}">Undo</button>`).join("<br>")}</div>` : "")
    + `<ul class="items">${dayIsEmpty(d) ? '<li class="empty">Nothing planned.</li>' : timeline(d)}</ul>`
    + `<div class="row" style="margin-top:.8rem"><button class="btn small primary" data-act="add" data-date="${d}">Add to this day</button><button class="btn small" data-act="change" data-date="${d}">Schedule change</button>`
    + (lv === "heavy" && !busy ? `<button class="btn small" data-act="lighten" data-date="${d}">Move extra to free days</button>` : "")
    + (busy ? `<button class="btn small ghost" data-act="unblock" data-date="${d}">Unmark busy</button>` : `<button class="btn small ghost" data-act="block" data-date="${d}">Mark as busy day</button>`) + "</div>";
}

function changeLabel(x: Item) {
  if (x.changeKind === "cancel") return `No class: ${S.week.classes.find((c) => c.id === x.ref)?.title ?? "a class"}.`;
  if (x.changeKind === "makeup") return `Make-up class: ${x.title}, ${fmtTime(x.time)}–${fmtTime(x.end ?? "")}.`;
  if (x.changeKind === "skiprest") return "Sunday rest used for studying.";
  return x.title;
}

/* ---------- Tasks ---------- */
function viewTasks() {
  const t = today(), upcoming = upcomingGoals();
  const past = goals().filter((g) => g.date < t).sort((a, b) => byDate(b, a));
  const loose = S.items.filter((i) => (i.type === "session" || i.type === "event") && !byId(i.parent) && i.date >= t).sort(byDate);
  const busy = S.items.filter((i) => i.type === "block" && i.date >= t).sort(byDate);
  const rows = (list: Item[]) => list.map((i) => itemRow(i, { showDate: true })).join("");

  const goalPanel = (g: Item) => {
    const kids = childrenOf(g.id), id = esc(g.id);
    return `<section class="panel">${goalCard(g)}${g.notes ? `<div class="notes" style="margin-top:.3rem">${linkify(g.notes)}</div>` : ""}`
      + (kids.length ? `<details ${diff(t, g.date) <= 14 ? "open" : ""} style="margin-top:.5rem"><summary class="eyebrow" style="cursor:pointer;padding:.4rem 0">${kids.length} study sessions</summary><ul class="items">${kids.map((k) => itemRow(k, { showDate: true, inGoal: true })).join("")}</ul></details>` : "")
      + `<div class="row" style="margin-top:.6rem"><button class="btn small" data-act="plan" data-id="${id}">${kids.length ? "Add more sessions" : "Plan sessions"}</button><button class="btn small ghost" data-act="add" data-parent="${id}">Add one session</button><button class="btn small ghost" data-act="edit" data-id="${id}">Edit</button></div></section>`;
  };

  return strip()
    + '<div class="phead" style="margin-bottom:1rem"><div><div class="eyebrow">Everything</div><h1 style="margin-bottom:0">Tasks</h1></div><div class="row"><button class="btn" data-act="add">Add task</button><button class="btn primary" data-act="plan">Plan study time</button></div></div>'
    + subjectsRow()
    + `<div class="grid2"><div class="stack">${upcoming.map(goalPanel).join("") || '<section class="panel"><p class="empty">No upcoming exams or deadlines. Add one, then let Hinay break it into study sessions.</p></section>'}</div>`
    + `<div class="stack"><section class="panel"><div class="phead"><h2>Last 7 days</h2></div>${history()}</section>`
    + `<section class="panel"><div class="phead"><h2>Other sessions and events</h2></div><ul class="items">${rows(loose) || '<li class="empty">None.</li>'}</ul></section>`
    + `<section class="panel"><div class="phead"><h2>Busy days</h2></div><ul class="items">${rows(busy) || '<li class="empty">None marked. Mark travel or packed days as busy so nothing gets planned on them.</li>'}</ul></section>`
    + (past.length ? `<section class="panel"><details><summary class="eyebrow" style="cursor:pointer">Past exams and deadlines (${past.length})</summary><ul class="items" style="margin-top:.5rem">${rows(past)}</ul></details></section>` : "")
    + "</div></div>";
}

/* ---------- everything about one subject (opens in the sheet) ---------- */
export function courseSheetHtml(c: string) {
  const t = today(), items = S.items.filter((i) => i.course === c && i.type !== "change");
  const byDateTime = (a: Item, b: Item) => byDate(a, b) || a.time.localeCompare(b.time);
  const upcoming = items.filter((i) => i.type !== "session" && i.type !== "block" && i.date >= t && !i.done).sort(byDateTime);
  const behind = items.filter((i) => i.type === "session" && !i.done && i.date < t).sort(byDateTime);
  const sessions = items.filter((i) => i.type === "session" && !i.done && i.date >= t).sort(byDateTime);
  const past = items.filter((i) => i.done || ((i.type === "exam" || i.type === "event") && i.date < t)).sort((a, b) => byDate(b, a));
  const list = (arr: Item[]) => `<ul class="items">${arr.map((i) => itemRow(i, { showDate: true })).join("")}</ul>`;

  const next = upcoming.find(isGoal);
  return `<p class="lede" style="font-size:.92rem;margin:0 0 .6rem">${next ? `Next: ${esc(next.title)}, ${relDay(next.date)}.` : "Nothing due coming up."} ${upcoming.length} coming up · ${sessions.length} sessions planned${behind.length ? ` · ${behind.length} behind` : ""}</p>`
    + `<div class="eyebrow" style="margin:.4rem 0 .2rem">Deadlines and exams</div>${upcoming.length ? list(upcoming) : '<p class="empty">Nothing coming up.</p>'}`
    + (behind.length ? `<div class="eyebrow" style="margin:.8rem 0 .2rem;color:var(--hot)">Behind</div>${list(behind)}` : "")
    + (sessions.length ? `<div class="eyebrow" style="margin:.8rem 0 .2rem">Study sessions</div>${list(sessions)}` : "")
    + (past.length ? `<details style="margin-top:.8rem"><summary class="eyebrow" style="cursor:pointer;padding:.3rem 0">Done and past (${past.length})</summary>${list(past)}</details>` : "")
    + `<div class="row" style="margin-top:.9rem"><button class="btn small" data-act="addcourse" data-course="${esc(c)}">Add to ${esc(c)}</button></div>`;
}
