// "Feeling swamped?": breathe, see the one next thing, and lighten days that are too full.

import { S } from "../state";
import { byDate, cap, level, load, onDay, slots, upcomingGoals } from "../schedule";
import { $, addDays, diff, esc, fmtDay, fmtH, relDay, today } from "../utils";
import { head, openSheet } from "./sheet";

/** Today's earliest unfinished session, or else the next one coming. */
function nextThing() {
  const t = today(), slotOf = slots(t);
  const startOf = (id: string) => slotOf[id]?.start ?? 9999;
  const todays = onDay(t).filter((i) => i.type === "session" && !i.done).sort((a, b) => startOf(a.id) - startOf(b.id));
  return todays[0] ?? S.items.filter((i) => i.type === "session" && !i.done && i.date > t).sort(byDate)[0];
}

export function calmSheet() {
  const t = today(), days = [0, 1, 2, 3, 4, 5, 6].map((k) => addDays(t, k));
  const sum = (f: (d: string) => number) => days.reduce((a, d) => a + f(d), 0);
  const heavy = days.filter((d) => level(d) === "heavy");
  const next = nextThing(), soon = upcomingGoals().filter((g) => diff(t, g.date) <= 7);

  openSheet(head("Hinay-hinay lang")
    + '<div class="breathe"><div class="orb" id="orb">Breathe</div><button class="btn small" id="orb-go">Start one minute of breathing</button></div>'
    + `<div class="callout"><b>Your one next thing:</b> ${next ? `${esc(next.title)} (${relDay(next.date)}${next.hours ? ", " + fmtH(next.hours) : ""})` : "Nothing pending. You are caught up."}</div>`
    + `<div class="callout">Next 7 days: <b class="num">${fmtH(sum(load))}</b> planned, <b class="num">${fmtH(sum(cap))}</b> of study time. `
    + (soon.length ? `${soon.length}${soon.length === 1 ? " exam or deadline" : " exams or deadlines"} this week: ${soon.map((g) => `${esc(g.title)} (${relDay(g.date)})`).join(", ")}.` : "No exams or deadlines this week.")
    + (heavy.length ? `<div class="row" style="margin-top:.5rem">${heavy.map((d) => `<button class="btn small" data-act="lighten" data-date="${d}">Lighten ${fmtDay(d)}</button>`).join("")}</div>` : "<br>Every day fits your hours.") + "</div>"
    + `<p class="hint" style="margin:.8rem 0">A full week isn't a test of your worth. Only today's list matters right now.</p>`,
  () => {
    const button = $<HTMLButtonElement>("#orb-go"), orb = $("#orb");
    button.onclick = () => {
      button.disabled = true; // a second timer would scramble the In / Out words
      orb.classList.add("go");
      orb.textContent = "In";
      let n = 0;
      const tick = setInterval(() => {
        n++;
        orb.textContent = n % 2 ? "Out" : "In";
        if (n < 12 && orb.isConnected) return; // 12 x 5 seconds = one minute
        clearInterval(tick);
        orb.classList.remove("go");
        orb.textContent = "Done";
        button.disabled = false;
      }, 5000);
    };
  });
}
