// "What changes": the list of suggested moves after a schedule change. You choose which to apply.

import { byId, type Proposal } from "../schedule";
import { put } from "../storage";
import { $, DOW, esc, parse, plural } from "../utils";
import { closeSheet, head, openSheet, toast } from "./sheet";

export function showProposal(title: string, p: Proposal) {
  // Needed moves start ticked. Optional "do it earlier" moves start unticked.
  const all = [...p.moves.map((m) => ({ ...m, pull: false })), ...p.pulls.map((m) => ({ ...m, pull: true }))];
  const nameOf = (id: string) => esc(byId(id)?.title);
  const dayName = (d: string) => DOW[parse(d).getDay()];

  let h = `${head("What changes")}<div class="callout" style="margin-top:1rem"><b>${esc(title)}</b> `;
  if (!all.length && !p.stuck.length) h += "Nothing else needs to move.</div>";
  else {
    h += (p.moves.length ? "Here's what I'd move so nothing goes over your hours or past an exam. " : "")
      + (p.pulls.length ? "You also gained time, so you could pull these earlier. " : "")
      + (all.length ? "Untick anything you want to keep as is." : "") + "</div>";
    if (all.length) h += '<ul class="preview">' + all.map((m, k) =>
      `<li><input type="checkbox" id="pp-${k}" ${m.pull ? "" : "checked"} aria-label="Move ${nameOf(m.id)}"><label for="pp-${k}" class="num" style="font-size:.78rem;color:var(--muted)">${m.pull ? "Earlier" : "Move"}</label>`
      + `<span style="overflow-wrap:anywhere">${nameOf(m.id)}</span><span class="num" style="font-size:.8rem">${dayName(m.from)} → ${dayName(m.to)} ${parse(m.to).getDate()}</span></li>`).join("") + "</ul>";
    if (p.stuck.length) h += `<div class="callout" style="margin-top:.6rem">No room before the exam for: ${p.stuck.map(nameOf).join(", ")}. Shorten or drop one of them from its Edit button.</div>`;
  }
  h += `<div class="sfoot"><button type="button" class="btn ghost" data-act="close">${all.length ? "Keep as is" : "Done"}</button>${all.length ? '<button type="button" class="btn primary" id="pp-apply">Apply</button>' : ""}</div>`;

  openSheet(h, () => {
    if (!all.length) return;
    $("#pp-apply").onclick = async () => {
      const chosen = all.filter((_, k) => $<HTMLInputElement>("#pp-" + k).checked);
      for (const m of chosen) {
        const it = byId(m.id);
        if (it) await put({ ...it, date: m.to, time: "" });
      }
      closeSheet();
      toast(chosen.length ? `Moved ${plural(chosen.length, "session")}.` : "Nothing moved.");
    };
  });
}
