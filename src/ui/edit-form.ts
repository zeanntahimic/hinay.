// The Add / Edit form.

import { TYPES, type Item, type ItemType } from "../state";
import { byDate, childrenOf, courses, goals, level, propose } from "../schedule";
import { del, put } from "../storage";
import { $, esc, fmtDay, isDate, picked, today, uid, val } from "../utils";
import { showProposal } from "./proposal";
import { closeSheet, errorLine, head, openSheet, showError, toast } from "./sheet";

export function editForm(existing: Item | null, preset: Partial<Item> = {}) {
  const isNew = !existing;
  const it: Item = existing ?? {
    id: uid(), type: "session", title: "", course: "", date: today(), time: "", hours: 1.5,
    done: false, parent: "", notes: "", created: Date.now(), ...preset,
  };
  const parents = goals().filter((g) => g.date >= today() || g.id === it.parent).sort(byDate);

  openSheet(head(isNew ? "Add" : "Edit") + '<form class="form" id="f-form" novalidate>'
    + `<div class="seg" role="radiogroup" aria-label="Kind">${Object.entries(TYPES).map(([k, name]) => `<input type="radio" name="f-type" id="ft-${k}" value="${k}" ${it.type === k ? "checked" : ""}><label for="ft-${k}">${name}</label>`).join("")}</div>`
    + `<label for="f-title">What is it?<input id="f-title" required maxlength="140" value="${esc(it.title)}" placeholder="e.g. Lecture II: parse trees"></label>`
    + `<div class="two"><label for="f-date">Date<input id="f-date" type="date" required value="${it.date}"></label><label for="f-time">Time <span class="hint">blank = Hinay picks</span><input id="f-time" type="time" value="${it.time}"></label></div>`
    + `<div class="two"><label for="f-course">Course<input id="f-course" list="f-courses" maxlength="40" value="${esc(it.course)}" placeholder="e.g. CMSC 124"></label><label for="f-hours">Hours<input id="f-hours" type="number" min="0" max="12" step="0.25" value="${it.hours}"></label></div>`
    + `<datalist id="f-courses">${courses().map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`
    + `<label for="f-parent" id="f-parent-l">Part of <span class="hint">links the session to an exam or deadline</span><select id="f-parent"><option value="">Nothing</option>${parents.map((g) => `<option value="${esc(g.id)}" ${g.id === it.parent ? "selected" : ""}>${esc(g.title)} (${fmtDay(g.date)})</option>`).join("")}</select></label>`
    + `<label for="f-notes">Details <span class="hint">video timestamps, PDF pages, examples. Links work</span><textarea id="f-notes" maxlength="4000" style="min-height:9rem">${esc(it.notes)}</textarea></label>`
    + errorLine("f-err")
    + `<div class="sfoot">${isNew ? "" : '<span class="left" id="f-delwrap"><button type="button" class="btn danger" id="f-del">Delete</button></span>'}<button type="button" class="btn ghost" data-act="close">Cancel</button><button type="submit" class="btn primary">${isNew ? "Add" : "Save"}</button></div></form>`,
  () => {
    const syncFields = () => {
      $("#f-parent-l").hidden = picked("f-type") !== "session";
      $<HTMLInputElement>("#f-hours").disabled = picked("f-type") === "block";
    };
    document.querySelectorAll('input[name="f-type"]').forEach((r) => r.addEventListener("change", syncFields));
    syncFields();
    $("#f-form").addEventListener("submit", (e) => { e.preventDefault(); void saveForm(it, isNew); });
    if (!isNew) connectDelete(it);
  });
}

async function saveForm(it: Item, isNew: boolean) {
  const type = (picked("f-type") || "session") as ItemType, title = val("#f-title").trim(), date = val("#f-date");
  if (!title) return showError("f-err", "Give it a name first.");
  if (!isDate(date)) return showError("f-err", "Pick a date.");

  const row: Item = {
    ...it, type, title, date,
    time: val("#f-time"),
    course: val("#f-course").trim(),
    hours: type === "block" ? 0 : Math.max(0, Number(val("#f-hours")) || 0),
    parent: type === "session" ? val("#f-parent") : "",
    notes: val("#f-notes").trim(),
  };
  // An old end time would be wrong after the start or length changes.
  if (row.time !== it.time || row.hours !== it.hours) delete row.end;

  closeSheet();
  await put(row);
  toast(isNew ? `Added to ${fmtDay(date)}.` : "Saved.");

  if (!isNew && (type === "exam" || type === "deadline") && date !== it.date) {
    // The exam moved: sessions that are now on or after it have to move too.
    const mustMove = childrenOf(it.id).filter((k) => !k.done && k.date >= date).map((k) => ({ id: k.id, before: date }));
    showProposal(`You moved ${title} to ${fmtDay(date)}.`, propose([it.date, date], mustMove));
  } else if ((type === "session" || type === "event") && level(date) === "heavy") {
    toast(`${fmtDay(date)} is now over your hours. Open it in the calendar to move things around.`);
  }
}

/** Delete asks once more in place, then offers Undo. */
function connectDelete(it: Item) {
  $("#f-del").onclick = () => {
    $("#f-delwrap").innerHTML = '<span class="row"><span style="font-size:.88rem">Delete this?</span><button type="button" class="btn small danger" id="f-del2">Delete</button></span>';
    $("#f-del2").focus();
    $("#f-del2").onclick = async () => { closeSheet(); await del(it.id); toast("Deleted.", () => void put(it)); };
  };
}
