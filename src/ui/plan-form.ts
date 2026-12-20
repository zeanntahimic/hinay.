// "Plan study time": split an exam or deadline into sessions, preview them, then add them.
// Phase 2 will add an AI planner next to Quick spread. It should return the same StudyPlan
// shape, so showPreview() can be used for both.

import { byId, cap, courses, load, upcomingGoals } from "../schedule";
import { put } from "../storage";
import { $, addDays, diff, esc, fmtDay, fmtH, isDate, picked, plural, today, uid, val } from "../utils";
import { closeSheet, errorLine, head, openSheet, showError, toast } from "./sheet";

interface PlanRequest {
  goalId: string; // "" = make a new exam or deadline
  title: string;
  type: "exam" | "deadline";
  date: string;
  time: string;
  course: string;
  start: string;
  hours: number; // 0 = Hinay decides
  topics: string;
}
interface StudyPlan {
  summary: string;
  sessions: { date: string; title: string; hours: number }[];
}

export function planForm(goalId = "") {
  openSheet(head("Plan study time") + '<form class="form" id="p-form" novalidate>'
    + '<p class="hint" style="margin:0">Say what is coming up. Quick spread splits it into sessions of up to 1.5 hours that fit the study time your schedule leaves you.</p>'
    + `<label for="p-for">Plan for<select id="p-for"><option value="">Something new</option>${upcomingGoals().map((x) => `<option value="${esc(x.id)}" ${goalId === x.id ? "selected" : ""}>${esc(x.title)} (${fmtDay(x.date)})</option>`).join("")}</select></label>`
    + '<div id="p-new"><div class="seg" role="radiogroup" aria-label="Kind" style="margin-bottom:.75rem"><input type="radio" name="p-type" id="pt-exam" value="exam" checked><label for="pt-exam">Exam</label><input type="radio" name="p-type" id="pt-deadline" value="deadline"><label for="pt-deadline">Deadline</label></div>'
    + '<label for="p-title">Name<input id="p-title" maxlength="140" placeholder="e.g. Math 55 Exam"></label>'
    + '<div class="two" style="margin-top:.75rem"><label for="p-date">Date<input id="p-date" type="date"></label><label for="p-time">Time <span class="hint">optional</span><input id="p-time" type="time"></label></div>'
    + `<label for="p-course" style="margin-top:.75rem">Course<input id="p-course" list="p-courses" maxlength="40" placeholder="e.g. Math 55"></label><datalist id="p-courses">${courses().map((c) => `<option value="${esc(c)}">`).join("")}</datalist></div>`
    + `<div class="two"><label for="p-start">Start from<input id="p-start" type="date" value="${today()}"></label><label for="p-hours">Total hours <span class="hint">blank = Hinay decides</span><input id="p-hours" type="number" min="0" max="60" step="0.5" placeholder="e.g. 8"></label></div>`
    + '<label for="p-topics">Topics or notes <span class="hint">one per line works best</span><textarea id="p-topics" placeholder="Limits and continuity&#10;Derivatives&#10;Problem Set 3"></textarea></label>'
    + errorLine("p-err")
    + '<div class="sfoot"><button type="submit" class="btn primary">Quick spread</button></div>'
    + '<p class="hint" style="margin:0">AI planning is off in this version.</p><div id="p-out"></div></form>',
  () => {
    const syncFields = () => { $("#p-new").hidden = !!val("#p-for"); };
    $("#p-for").addEventListener("change", syncFields);
    syncFields();
    $("#p-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const request = readForm();
      if (request) showPreview(request, quickSpread(request));
    });
  });
}

function readForm(): PlanRequest | null {
  const goal = byId(val("#p-for"));
  const start = val("#p-start") > today() ? val("#p-start") : today();
  const shared = { start, hours: Number(val("#p-hours")) || 0, topics: val("#p-topics").trim() };
  const request: PlanRequest = goal
    ? { ...shared, goalId: goal.id, title: goal.title, type: goal.type === "deadline" ? "deadline" : "exam", date: goal.date, time: goal.time, course: goal.course }
    : { ...shared, goalId: "", title: val("#p-title").trim(), type: picked("p-type") === "deadline" ? "deadline" : "exam", date: val("#p-date"), time: val("#p-time"), course: val("#p-course").trim() };
  const problem = !request.title || !isDate(request.date) ? "Give it a name and a date first."
    : request.date <= start ? "The date has to be after your start date." : "";
  showError("p-err", problem);
  return problem ? null : request;
}

/** Plan without AI: up to 1.5 h a day, only on days with free hours, going through the topics in order. */
function quickSpread(p: PlanRequest): StudyPlan {
  let remaining = p.hours > 0 ? p.hours : Math.max(2, Math.min(12, diff(p.start, p.date) * 1.5));
  const topics = p.topics.split(/\n|;/).map((s) => s.trim()).filter(Boolean);
  const sessions: StudyPlan["sessions"] = [];
  for (let d = p.start; d < p.date && remaining > 0.01; d = addDays(d, 1)) {
    const hours = Math.floor(Math.min(remaining, cap(d) - load(d), 1.5) * 4) / 4; // whole quarter hours
    if (hours < 0.5) continue;
    const k = sessions.length;
    sessions.push({ date: d, title: topics.length ? "Review: " + topics[k % topics.length] : `${p.title} study, part ${k + 1}`, hours });
    remaining -= hours;
  }
  if (!sessions.length) return { summary: "There are no free hours between your start date and the due date. Try an earlier start.", sessions };
  if (sessions.length > 1 && p.type === "exam") sessions[sessions.length - 1].title = "Practice test and final review";
  const total = sessions.reduce((a, s) => a + s.hours, 0);
  return {
    summary: `Spread ${fmtH(total)} over ${plural(sessions.length, "session")} using the free hours you have.${remaining > 0.01 ? ` There wasn't room for ${fmtH(remaining)} more.` : ""}`,
    sessions,
  };
}

/** Show the plan. Nothing is saved until "Add these to my plan" is tapped. */
function showPreview(p: PlanRequest, plan: StudyPlan) {
  const out = $("#p-out");
  out.innerHTML = `<div class="callout" style="margin-top:1rem">${esc(plan.summary)}</div>`
    + (plan.sessions.length
      ? `<ul class="preview">${plan.sessions.map((s, k) => `<li><input type="checkbox" checked id="pv-${k}" aria-label="Keep ${esc(s.title)}"><label for="pv-${k}" class="num" style="font-size:.8rem;color:var(--muted)">${fmtDay(s.date)}</label><span style="overflow-wrap:anywhere">${esc(s.title)}</span><span class="num">${fmtH(s.hours)}</span></li>`).join("")}</ul><div class="sfoot"><button type="button" class="btn primary" id="p-add">Add these to my plan</button></div>`
      : "");
  if (!plan.sessions.length) return;

  const add = $<HTMLButtonElement>("#p-add");
  add.onclick = async () => {
    add.disabled = true; // a double tap must not add everything twice
    const keep = plan.sessions.filter((_, k) => $<HTMLInputElement>("#pv-" + k).checked);
    const goalId = p.goalId || uid();
    if (!p.goalId) await put({ id: goalId, type: p.type, title: p.title, course: p.course, date: p.date, time: p.time, notes: p.topics });
    for (const s of keep) await put({ id: uid(), type: "session", title: s.title, course: p.course, date: s.date, hours: s.hours, parent: goalId });
    closeSheet();
    toast(`Added ${plural(keep.length, "session")} for ${p.title}.`);
  };
}
