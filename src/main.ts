// Start here. Loads the saved data, draws the screen, and connects every button.

import "./style.css";
import { S, render, setRenderer, type View } from "./state";
import { byId, onDay, propose } from "./schedule";
import { del, loadData, put, watchOtherTabs } from "./storage";
import { lightenDay, runCarry, splitSession } from "./moves";
import { applyTheme, setupTheme } from "./theme";
import { $, courseColor, esc, firstOfMonth, fmtDay, short, today, uid } from "./utils";
import { calmSheet } from "./ui/calm-sheet";
import { changeForm } from "./ui/change-form";
import { editForm } from "./ui/edit-form";
import { planForm } from "./ui/plan-form";
import { showProposal } from "./ui/proposal";
import { importForm, settingsForm } from "./ui/settings-form";
import { closeSheet, head, openSheet, setupSheet, toast } from "./ui/sheet";
import { courseSheetHtml, drawView } from "./ui/views";

/* ---------- which screen: #today, #calendar or #tasks in the address ---------- */
function route() {
  const name = location.hash.slice(1);
  S.view = (["today", "calendar", "tasks"].includes(name) ? name : "today") as View;
  render();
  window.scrollTo(0, 0);
}

/* ---------- buttons: data-act="name" in the HTML runs actions.name ---------- */
const actions: Record<string, (el: HTMLElement) => unknown> = {
  close: closeSheet,
  calm: calmSheet,
  import: importForm,
  plan: (el) => planForm(el.dataset.id),
  change: (el) => changeForm(el.dataset.date),

  add: (el) => {
    const parent = byId(el.dataset.parent);
    editForm(null, { ...(el.dataset.date && { date: el.dataset.date }), ...(parent && { parent: parent.id, course: parent.course }) });
  },
  edit: (el) => { const it = byId(el.dataset.id); if (it) editForm(it); },
  split: (el) => { const it = byId(el.dataset.id); if (it) return splitSession(it); },
  drop: async (el) => {
    const it = byId(el.dataset.id);
    if (!it) return;
    await del(it.id);
    toast(`Let go of ${short(it.title, 30)}.`, () => void put(it));
  },

  course: (el) => {
    const c = el.dataset.course ?? "";
    openSheet(head(`<span class="course" style="--cc:${courseColor(c)}">${esc(c)}</span>`) + courseSheetHtml(c));
  },
  addcourse: (el) => editForm(null, { course: el.dataset.course }),

  undochange: async (el) => {
    const change = byId(el.dataset.id);
    if (!change) return;
    await del(change.id);
    const p = propose([change.date]);
    if (p.moves.length || p.pulls.length) showProposal("Change undone.", p); else toast("Change undone.");
  },

  // calendar
  goday: (el) => {
    S.sel = el.dataset.date!;
    S.month = firstOfMonth(S.sel);
    if (location.hash === "#calendar") render(); else location.hash = "#calendar";
  },
  sel: (el) => {
    S.sel = el.dataset.date!;
    render();
    // On a phone the day's details are below the month, so scroll down to them.
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (window.innerWidth < 860) $("#daypanel").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    else $(`.cell[data-date="${S.sel}"]`).focus();
  },
  mprev: () => moveMonth(-1),
  mnext: () => moveMonth(1),
  mtoday: () => { S.sel = today(); S.month = firstOfMonth(S.sel); render(); },

  // days
  block: async (el) => {
    const date = el.dataset.date!;
    await put({ id: uid(), type: "block", title: "Busy", date });
    toast(fmtDay(date) + " marked busy.");
  },
  unblock: async (el) => {
    const date = el.dataset.date!;
    for (const b of onDay(date).filter((i) => i.type === "block")) await del(b.id);
    toast(fmtDay(date) + " is free again.");
  },
  lighten: async (el) => {
    await lightenDay(el.dataset.date!);
    if (!$("#scrim").hidden) closeSheet();
  },
};

function moveMonth(by: number) {
  const m = S.month ?? firstOfMonth(today());
  S.month = new Date(m.getFullYear(), m.getMonth() + by, 1);
  render();
}

document.addEventListener("click", (e) => {
  const el = (e.target as Element).closest<HTMLElement>("[data-act]");
  if (el) actions[el.dataset.act!]?.(el); // checkboxes have no click action, see "change" below
});

// The milestone card is not a real button, so make Enter and Space work on it.
document.addEventListener("keydown", (e) => {
  const el = e.target as HTMLElement;
  if ((e.key === "Enter" || e.key === " ") && el.matches('[role="button"][data-act]')) { e.preventDefault(); el.click(); }
});

// Ticking a session or deadline.
document.addEventListener("change", async (e) => {
  const box = e.target as HTMLInputElement;
  const it = box.dataset.act === "toggle" ? byId(box.dataset.id) : undefined;
  if (!it) return;
  await put({ ...it, done: box.checked });
  if (box.checked && it.type === "session" && it.date === today()) {
    const left = onDay(today()).filter((i) => i.type === "session" && !i.done).length;
    toast(left ? `Nice. ${left} left today.` : "That's everything for today. Go rest.");
  }
});

$("#fab").onclick = () => editForm(null, S.view === "calendar" && S.sel ? { date: S.sel } : {});
$("#btn-settings").onclick = settingsForm;
window.addEventListener("hashchange", route);

// An installed app can stay open for days. When you come back on a new day, start that day.
let lastDay = today();
function checkNewDay() {
  if (document.hidden || lastDay === today()) return;
  lastDay = today();
  render();
  void runCarry();
}
window.addEventListener("focus", checkNewDay);
document.addEventListener("visibilitychange", checkNewDay);

/* ---------- go ---------- */
loadData();
setRenderer(() => { applyTheme(); drawView(); });
setupSheet();
setupTheme();
watchOtherTabs();
route();
void runCarry();
