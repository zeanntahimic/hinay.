// Settings, the weekly classes, and import / backup.

import { S, type PlannerData, type ThemeMode, type Week } from "../state";
import { runCarry } from "../moves";
import { currentData, putSettings, putWeek, readImport, replaceAll } from "../storage";
import { THEMES, THEME_NAMES } from "../theme";
import { $, DOWL, esc, fmtTime, isTime, mins, picked, plural, today, uid, val } from "../utils";
import { closeSheet, errorLine, head, openSheet, showError, toast } from "./sheet";

const h3 = (text: string) => `<h3 style="font:700 1rem/1.2 var(--display);margin:.4rem 0 0">${text}</h3>`;

const classCount = (w: Week) => `${w.classes.length} ${w.classes.length === 1 ? "class" : "classes"}`;

/* ---------- settings ---------- */
export function settingsForm() {
  const s = S.settings;
  const field = (id: string, label: string, value: string | number, type: string, extra = "") =>
    `<label for="${id}">${label}<input id="${id}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const minutes = (id: string, label: string, value: number, min: number, max: number) => field(id, label, value, "number", `min="${min}" max="${max}"`);
  // A time box can't show "24:00", so midnight is shown as 00:00.
  const studyEnd = s.studyEnd === "24:00" ? "00:00" : s.studyEnd;

  openSheet(head("Settings") + '<form class="form" id="s-form">'
    + field("s-name", "Your name", s.name, "text", 'maxlength="30"')
    + `<div class="callout">Your classes: <b>${classCount(S.week)}</b> a week. <button type="button" class="btn small" id="s-week">Edit my classes</button></div>`
    + h3("Theme")
    + `<div class="seg" role="radiogroup" aria-label="Theme">${THEMES.map((m) => `<input type="radio" name="s-theme" id="st-${m}" value="${m}" ${s.theme === m ? "checked" : ""}><label for="st-${m}">${THEME_NAMES[m]}</label>`).join("")}</div>`
    + h3("Routine")
    + `<div class="three">${minutes("s-cm", "Commute (min)", s.commute, 0, 180)}${minutes("s-rcm", "Rush hour commute", s.rushCommute, 0, 180)}${minutes("s-ck", "Cook + eat + rest after home (min)", s.cookEat, 0, 240)}</div>`
    + `<div class="three">${minutes("s-ln", "Lunch (min)", s.lunch, 0, 120)}${field("s-end", "Study ends", studyEnd, "time")}${field("s-ws", "Weekend start", s.weekendStart, "time")}</div>`
    + `<div class="three">${field("s-dn", "Weekend dinner", s.dinner, "time")}${field("s-rs", "Sunday rest from", s.restStart, "time")}${field("s-re", "Sunday rest to", s.restEnd, "time")}</div>`
    + `<div class="two">${minutes("s-ps", "Study block (min)", s.pomoStudy, 15, 240)}${minutes("s-pr", "Rest after each block (min)", s.pomoRest, 0, 120)}</div>`
    + h3("Your data")
    + '<p class="hint" style="margin:0">Your plan is saved on this device only. Download a backup now and then, especially before clearing your browser.</p>'
    + '<div class="row"><button type="button" class="btn small" id="s-backup">Download a backup</button><button type="button" class="btn small" data-act="import">Import data</button></div>'
    + '<div class="sfoot"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>',
  () => {
    $("#s-week").onclick = weekForm;
    $("#s-backup").onclick = downloadBackup;
    $("#s-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      // An empty box keeps the value you had.
      const num = (id: string, old: number) => (val("#" + id) === "" ? old : Number(val("#" + id)));
      const time = (id: string, old: string) => (isTime(val("#" + id)) ? val("#" + id) : old);
      const end = time("s-end", s.studyEnd);
      await putSettings({
        ...s,
        name: val("#s-name").trim(), theme: picked("s-theme") as ThemeMode,
        commute: num("s-cm", s.commute), rushCommute: num("s-rcm", s.rushCommute), cookEat: num("s-ck", s.cookEat), lunch: num("s-ln", s.lunch),
        studyEnd: end === "00:00" ? "24:00" : end, weekendStart: time("s-ws", s.weekendStart), dinner: time("s-dn", s.dinner),
        restStart: time("s-rs", s.restStart), restEnd: time("s-re", s.restEnd),
        pomoStudy: num("s-ps", s.pomoStudy), pomoRest: num("s-pr", s.pomoRest),
      });
      closeSheet();
      toast("Settings saved.");
    });
  });
}

/* ---------- weekly classes ---------- */
function weekForm() {
  // Edit a copy, so Cancel really cancels.
  const draft: Week = structuredClone(S.week);
  const days = [1, 2, 3, 4, 5, 6, 0];

  const dayBlock = (d: number) => {
    const list = draft.classes.filter((c) => c.day === d).sort((a, b) => mins(a.start) - mins(b.start));
    return `<div class="dayblk"><h3>${DOWL[d]}</h3>`
      + (list.map((c) => `<div class="cl"><span>${esc(c.title)} <span class="when">${fmtTime(c.start)}–${fmtTime(c.end)}</span></span><button type="button" data-rm="${esc(c.id)}" aria-label="Remove ${esc(c.title)}">Remove</button></div>`).join("") || '<div class="hint">No classes</div>')
      + `<label class="hint" style="display:flex;gap:.4rem;align-items:center;margin-top:.3rem">Wake-up (matters when you're home before class) <input type="time" data-wake="${d}" value="${draft.wake[d] ?? ""}" style="width:auto"></label></div>`;
  };

  const draw = () => {
    openSheet(head("My classes") + `<div class="wk">${days.map(dayBlock).join("")}</div>`
      + `<form class="form" id="w-add" style="margin-top:1rem">${h3("Add a class or fixed meeting")}`
      + `<div class="two"><label for="w-day">Day<select id="w-day">${days.map((d) => `<option value="${d}">${DOWL[d]}</option>`).join("")}</select></label><label for="w-title">Name<input id="w-title" maxlength="60" placeholder="e.g. CMSC 142"></label></div>`
      + '<div class="two"><label for="w-start">Starts<input id="w-start" type="time"></label><label for="w-end">Ends<input id="w-end" type="time"></label></div>'
      + errorLine("w-err") + '<div class="row"><button class="btn" type="submit">Add</button></div></form>'
      + '<div class="sfoot"><button type="button" class="btn ghost" data-act="close">Cancel</button><button type="button" class="btn primary" id="w-save">Save my classes</button></div>',
    () => {
      const sheet = $("#sheet");
      // Redrawing would jump to the top, so go back to where you were.
      const redraw = () => { const y = sheet.scrollTop; draw(); sheet.scrollTop = y; };
      sheet.querySelectorAll<HTMLElement>("[data-rm]").forEach((b) => {
        b.onclick = () => { draft.classes = draft.classes.filter((c) => c.id !== b.dataset.rm); redraw(); };
      });
      sheet.querySelectorAll<HTMLInputElement>("[data-wake]").forEach((i) => {
        i.onchange = () => { const d = i.dataset.wake!; if (isTime(i.value)) draft.wake[d] = i.value; else delete draft.wake[d]; };
      });
      $("#w-add").addEventListener("submit", (e) => {
        e.preventDefault();
        const title = val("#w-title").trim(), start = val("#w-start"), end = val("#w-end"), day = val("#w-day");
        if (!title || !isTime(start) || !isTime(end) || mins(end) <= mins(start)) return showError("w-err", "Add a name and a start time before the end time.");
        draft.classes.push({ id: "c" + uid(), day: Number(day), title, start, end });
        redraw();
        $<HTMLSelectElement>("#w-day").value = day; // ready for the next class on the same day
      });
      $("#w-save").onclick = async () => { await putWeek(draft); closeSheet(); toast("Your classes are saved."); };
    });
  };
  draw();
}

/* ---------- import and backup ---------- */
function downloadBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(currentData(), null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `hinay-backup-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function importForm() {
  openSheet(head("Import data") + '<form class="form" id="i-form" novalidate>'
    + '<p class="hint" style="margin:0">Choose a Hinay backup file, or paste its text. You will see what is in it before anything changes.</p>'
    + '<label for="i-file">Backup file<input id="i-file" type="file" accept=".json,application/json,text/plain"></label>'
    + `<label for="i-text">Or paste the text<textarea id="i-text" spellcheck="false" autocapitalize="off" placeholder='{"items":[…],"settings":{…},"week":{…}}'></textarea></label>`
    + errorLine("i-err")
    + '<div class="sfoot"><button type="button" class="btn ghost" data-act="close">Cancel</button><button type="submit" class="btn primary">Check it</button></div><div id="i-out"></div></form>',
  () => {
    const file = $<HTMLInputElement>("#i-file"), box = $<HTMLTextAreaElement>("#i-text");
    const reset = () => { $("#i-out").innerHTML = ""; showError("i-err", ""); };
    file.onchange = async () => { reset(); if (file.files?.[0]) box.value = await file.files[0].text(); };
    box.oninput = reset;
    $("#i-form").addEventListener("submit", (e) => {
      e.preventDefault();
      reset();
      if (!box.value.trim()) return showError("i-err", "Choose a file or paste the text first.");
      const result = readImport(box.value);
      if (!result.ok) return showError("i-err", result.error);
      confirmImport(result.data, result.skipped);
    });
  });
}

function confirmImport(data: PlannerData, skipped: number) {
  $("#i-out").innerHTML = `<div class="callout" style="margin-top:1rem">Found <b>${plural(data.items.length, "item")}</b> and <b>${classCount(data.week)}</b>.`
    + (skipped ? ` ${plural(skipped, "item")} couldn't be read and will be left out.` : "")
    + (S.items.length || S.week.classes.length ? ` This <b>replaces</b> everything on this device now (${plural(S.items.length, "item")}).` : "")
    + '</div><div class="sfoot"><button type="button" class="btn primary" id="i-go">Import this</button></div>';
  $("#i-go").scrollIntoView({ block: "nearest" });
  $("#i-go").onclick = async () => {
    const before = structuredClone(currentData());
    closeSheet();
    await replaceAll(data);
    await runCarry(); // imported sessions from past days carry over like any others
    toast(`Imported ${plural(data.items.length, "item")}.`, () => void replaceAll(before));
  };
}
