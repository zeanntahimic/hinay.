// Try a real AI call with your own key, before the Settings screen for it exists.
//   npm run try-ai            (Groq)
//   npm run try-ai -- gemini  (or: grok)
// The key is typed in hidden, used for one call with made-up example data, and not saved anywhere.

import { createServer } from "vite";

const provider = process.argv[2] ?? "groq";
if (!["groq", "gemini", "grok"].includes(provider)) { console.log("Use groq, gemini or grok."); process.exit(1); }
if (!process.stdin.isTTY) { console.log("Run this in a terminal, so the key can be typed in hidden."); process.exit(1); }

/** Ask for text without showing it on screen. */
function askHidden(question) {
  process.stdout.write(question);
  process.stdin.setRawMode(true).setEncoding("utf8").resume();
  return new Promise((resolve) => {
    let typed = "";
    process.stdin.on("data", (chunk) => {
      for (const ch of chunk) {
        if (ch === "\u0003") process.exit(1); // Ctrl+C
        else if (ch === "\r" || ch === "\n") { process.stdin.setRawMode(false).pause(); process.stdout.write("\n"); return resolve(typed); }
        else if (ch === "\u007f") typed = typed.slice(0, -1); // Backspace
        else typed += ch;
      }
    });
  });
}

const key = await askHidden(`Paste your ${provider} key (it stays hidden), then press Enter: `);
// Vite can load the app's TypeScript files for us.
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
try {
  const { askHinay } = await vite.ssrLoadModule("/src/ai/tasks.ts");
  const { addDays, fmtDay, today } = await vite.ssrLoadModule("/src/utils.ts");
  const text = `CMSC 124 Midterm on ${fmtDay(addDays(today(), 10))}. Coverage: regular expressions, parsing, attribute grammars.`;
  console.log(`Sending this example announcement: "${text}"`);
  const started = Date.now();
  const result = await askHinay({ config: { provider }, key }, { name: "ask" }, text);
  console.log(`Answered in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  if (result.ok) {
    const { message, add, warnings, questions, dropped } = result.data;
    console.log(message);
    console.table(add.map(({ type, date, time, hours, title }) => ({ type, date, time, hours, title })));
    console.log({ warnings, questions, dropped });
  } else console.log("It didn't work:", result.error);
} finally {
  await vite.close();
}
