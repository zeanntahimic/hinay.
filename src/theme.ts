// Auto / Light / Dark. The choice is part of Settings. A copy is kept under "hinay-theme"
// so the tiny script in index.html can apply it before the first paint.

import { S, type ThemeMode } from "./state";
import { putSettings } from "./storage";
import { $ } from "./utils";

export const THEMES: ThemeMode[] = ["auto", "light", "dark"];
export const THEME_NAMES: Record<ThemeMode, string> = { auto: "Auto (follows device)", light: "Light", dark: "Dark" };

/** Make the page match S.settings.theme. */
export function applyTheme() {
  const mode = S.settings.theme, root = document.documentElement;
  if (mode === "auto") delete root.dataset.theme; else root.dataset.theme = mode;
  try { localStorage.setItem("hinay-theme", mode); } catch { /* still works for this visit */ }

  const b = $("#btn-theme");
  b.dataset.mode = mode;
  b.title = "Theme: " + THEME_NAMES[mode];
  b.setAttribute("aria-label", `Theme: ${THEME_NAMES[mode]}. Tap to change.`);
  // Color the phone's status bar to match.
  const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
  $<HTMLMetaElement>('meta[name="theme-color"]').content = bg;
}

export function setupTheme() {
  applyTheme();
  $("#btn-theme").onclick = () => {
    const theme = THEMES[(THEMES.indexOf(S.settings.theme) + 1) % THEMES.length];
    void putSettings({ ...S.settings, theme });
  };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
}
