# Hinay

A calm study planner. Each day fills like a glass: planned hours against the hours you really have.

**Status:** Phase 1. The app runs fully on your device: no account, no AI, no server.
The plan for later phases is in [docs/HINAY_BUILD_SPEC.md](docs/HINAY_BUILD_SPEC.md), and the original
one-file app is [docs/hinay-reference.html](docs/hinay-reference.html).

## Run it on your computer

1. Install [Node.js](https://nodejs.org) 22.12 or newer. Check with `node -v`.
2. In this folder, run `npm install` (only needed the first time).
3. Run `npm run dev` and open the address it prints (usually http://localhost:5173).

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app while you edit. The page updates when you save a file. |
| `npm run check` | Looks for type mistakes. |
| `npm run build` | Makes the finished app in the `dist` folder. |
| `npm run preview` | Serves `dist`. Use this to test installing and offline use. |

## Put it online (needed to install it on a phone)

Android only installs apps from a secure `https://` address.

1. Push this project to GitHub.
2. Make a free account at Vercel, Netlify or Cloudflare Pages, and import the repository.
3. Build command: `npm run build`. Output folder: `dist`. There are no environment variables yet.
4. Open the address in Chrome on your phone, then menu (⋮) → **Add to Home screen** → **Install**.

## Your data

Your plan is saved in this browser, on this device only. Clearing the browser's data deletes it,
so use **Settings → Download a backup** now and then. **Settings → Import data** reads a backup
file, or pasted text shaped like `{"items": [...], "settings": {...}, "week": {...}}`.

Each web address has its own storage. A plan made at `localhost` won't appear on your online copy
until you move it with a backup.

## Where things are

| File | What is in it |
|---|---|
| `src/main.ts` | Starts the app and connects the buttons |
| `src/state.ts` | Data types and the shared state, `S` |
| `src/schedule.ts` | Study hours per day, how full a day is, where sessions can move |
| `src/storage.ts` | Save, load, and check imported data |
| `src/moves.ts` | Carry-over, lighten a day, split a session |
| `src/ui/views.ts`, `src/ui/pieces.ts` | The three screens and their parts |
| `src/ui/*-form.ts`, `src/ui/calm-sheet.ts` | The pop-up sheets |
| `src/style.css` | Reference CSS, then a short "App additions" part at the end |

Two rules to keep: anything the user typed goes through `esc()` before it goes into HTML, and dates
are always `"YYYY-MM-DD"` text.
