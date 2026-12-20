// "Schedule change": a cancelled class, a make-up class, a moved exam, or studying through Sunday rest.

import { S } from "../state";
import { byId, childrenOf, propose, upcomingGoals } from "../schedule";
import { put } from "../storage";
import { $, esc, fmtDay, fmtTime, isDate, isTime, mins, parse, picked, today, uid, val } from "../utils";
import { showProposal } from "./proposal";
import { errorLine, head, openSheet, showError } from "./sheet";

export function changeForm(date = today()) {
  const kinds = [["cancel", "No class"], ["makeup", "Make-up class"], ["exam", "Exam or deadline moved"], ["skiprest", "Use Sunday rest"]];
  openSheet(head("Schedule change") + '<form class="form" id="c-form" novalidate>'
    + `<div class="seg" role="radiogroup" aria-label="Kind of change">${kinds.map(([k, name], n) => `<input type="radio" name="c-kind" id="ck-${k}" value="${k}" ${n ? "" : "checked"}><label for="ck-${k}">${name}</label>`).join("")}</div>`
    + `<label for="c-date" id="c-date-l">Date<input id="c-date" type="date" value="${date}"></label>`
    + '<label for="c-class" id="c-class-l">Which class<select id="c-class"></select></label>'
    + `<div id="c-mk"><label for="c-title">Class<input id="c-title" list="c-cls" maxlength="60" placeholder="e.g. CMSC 124"></label><datalist id="c-cls">${[...new Set(S.week.classes.map((c) => c.title))].map((t) => `<option value="${esc(t)}">`).join("")}</datalist><div class="two" style="margin-top:.75rem"><label for="c-start">Starts<input id="c-start" type="time"></label><label for="c-end">Ends<input id="c-end" type="time"></label></div></div>`
    + `<div id="c-ex"><label for="c-goal">Which one<select id="c-goal">${upcomingGoals().map((g) => `<option value="${esc(g.id)}">${esc(g.title)} (${fmtDay(g.date)})</option>`).join("")}</select></label><label for="c-new" style="margin-top:.75rem">New date<input id="c-new" type="date"></label></div>`
    + errorLine("c-err")
    + '<div class="sfoot"><button type="button" class="btn ghost" data-act="close">Cancel</button><button type="submit" class="btn primary">See what changes</button></div></form>',
  () => {
    const fillClasses = () => {
      const d = val("#c-date"), wd = isDate(d) ? parse(d).getDay() : -1;
      const list = S.week.classes.filter((c) => c.day === wd).sort((a, b) => mins(a.start) - mins(b.start));
      $("#c-class").innerHTML = list.map((c) => `<option value="${esc(c.id)}">${esc(c.title)} (${fmtTime(c.start)})</option>`).join("") || '<option value="">No classes that day</option>';
    };
    const syncFields = () => {
      const k = picked("c-kind");
      $("#c-class-l").hidden = k !== "cancel";
      $("#c-mk").hidden = k !== "makeup";
      $("#c-ex").hidden = k !== "exam";
      $("#c-date-l").hidden = k === "exam";
    };
    document.querySelectorAll('input[name="c-kind"]').forEach((r) => r.addEventListener("change", syncFields));
    $("#c-date").addEventListener("change", fillClasses);
    fillClasses();
    syncFields();
    $("#c-form").addEventListener("submit", (e) => { e.preventDefault(); void submitChange(); });
  });
}

async function submitChange() {
  const kind = picked("c-kind"), d = val("#c-date");
  const fail = (message: string) => showError("c-err", message);
  const base = { id: uid(), type: "change", changeKind: kind, date: d, hours: 0 } as const;

  if (kind === "cancel") {
    const c = S.week.classes.find((x) => x.id === val("#c-class"));
    if (!isDate(d) || !c) return fail("Pick a date that has that class.");
    await put({ ...base, ref: c.id, title: "No class: " + c.title });
    showProposal(`No ${c.title} on ${fmtDay(d)}.`, propose([d]));
  } else if (kind === "makeup") {
    const title = val("#c-title").trim(), start = val("#c-start"), end = val("#c-end");
    if (!isDate(d) || !title || !isTime(start) || !isTime(end) || mins(end) <= mins(start)) return fail("Add the class, the date and its times.");
    await put({ ...base, title, time: start, end });
    showProposal(`Make-up ${title} on ${fmtDay(d)}.`, propose([d]));
  } else if (kind === "skiprest") {
    if (!isDate(d) || parse(d).getDay() !== S.settings.restDay) return fail("Pick a Sunday.");
    await put({ ...base, title: "Sunday rest used for studying" });
    showProposal(`Rest on ${fmtDay(d)} is now study time. It comes back next week.`, propose([d]));
  } else {
    const g = byId(val("#c-goal")), newDate = val("#c-new");
    if (!g || !isDate(newDate)) return fail("Pick which one and its new date.");
    await put({ ...g, date: newDate });
    const mustMove = childrenOf(g.id).filter((x) => !x.done && x.date >= newDate).map((x) => ({ id: x.id, before: newDate }));
    showProposal(`${g.title} moved to ${fmtDay(newDate)}.`, propose([g.date, newDate], mustMove));
  }
}
