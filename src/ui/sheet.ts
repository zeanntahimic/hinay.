// The pop-up sheet (all forms open in it) and the small message at the bottom (toast).

import { $, esc } from "../utils";

let lastFocus: HTMLElement | null = null;

/** Everything behind the sheet can't be clicked or tabbed to while it is open. */
function setBehind(inert: boolean) {
  for (const sel of ["header.bar", "main", "#fab"]) $(sel).inert = inert;
}

export function openSheet(html: string, after?: () => void) {
  const sheet = $("#sheet");
  if ($("#scrim").hidden) lastFocus = document.activeElement as HTMLElement | null;
  sheet.innerHTML = html;
  sheet.scrollTop = 0;
  $("#scrim").hidden = false;
  setBehind(true);
  after?.(); // the form connects its buttons and hides unused fields first, then gets focus
  const first = sheet.querySelector<HTMLElement>("input:not([type=radio]):not([type=checkbox]),select,textarea,button.primary") ?? sheet.querySelector("button");
  first?.focus();
}

export function closeSheet() {
  $("#scrim").hidden = true;
  $("#sheet").innerHTML = "";
  setBehind(false);
  lastFocus?.focus();
}

export function setupSheet() {
  $("#scrim").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeSheet(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#scrim").hidden) closeSheet(); });
}

/** The title row of a sheet. Takes HTML, so escape anything the user typed. */
export const head = (titleHtml: string) =>
  `<div class="shead"><h2 id="sheet-title">${titleHtml}</h2><button class="iconbtn" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;

/** The red line under a form. */
export const errorLine = (id: string) => `<p id="${id}" class="hint" role="alert" style="color:var(--hot)" hidden></p>`;
export function showError(id: string, message: string) {
  const el = $("#" + id);
  el.textContent = message;
  el.hidden = !message;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(message: string, undo?: () => void) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(message)}</span>` + (undo ? '<button type="button" id="toast-undo">Undo</button>' : "");
  t.hidden = false;
  if (undo) $("#toast-undo").onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}
