# Hinay: build spec for a standalone app

Give this file and `hinay-reference.html` to Claude Code. Start with:
> Read HINAY_BUILD_SPEC.md and hinay-reference.html. Build Phase 1 first, then stop and show me.

---

> **Changed Dec 20, 2026 (this replaces anything below that disagrees):**
> - Hinay will be on the Google Play Store. AI is **bring your own key** only. The owner's key never powers other users' AI.
> - The app calls the chosen provider (Groq, Gemini, Grok, or a custom OpenAI-compatible address) **directly from the device**. There is no AI server function, no AI env vars and no server rate limit. Section 4's proxy is dropped; its three tasks and tone rules stay.
> - The key lives only in Android secure storage (Keystore). Never in logs, sync, backups or exports.
> - Data is local-first. Cloud sync is optional and off by default.
> - AI results have a "Report this suggestion" option.

## 1. What Hinay is

Hinay is a calm study planner for a university student in the Philippines who gets overwhelmed when work piles up. It shows the day's plan, a month calendar where each day "fills like a glass" with planned hours against free hours, exam and deadline countdowns, and study sessions that carry over when missed. AI helps break exams into sessions and rebalance overloaded days.

Today it runs as a Claude artifact. The goal is the **same app as a real installable app** that anyone can use **without Claude**, **free to run**, with an **AI provider other than Claude** (Grok first, swappable).

`hinay-reference.html` is the current working app in one file (UI, logic, data model, prompts). Treat it as the source of truth for behavior and design. Port it; don't redesign it.

## 2. Hard requirements

1. **Installable app:** a PWA that installs to the Android home screen and runs on desktop browsers. Offline view of cached data. (Optional later: wrap with Capacitor for a Play Store APK.)
2. **No Claude dependency:** remove every `window.claude` / `claude.use(...)` call. Replace `db` with the backend below and `sample` with the AI proxy below.
3. **Free to run** on free tiers for a small number of users.
4. **The API key never reaches the browser.** All AI calls go through a server function.
5. **Beginner-maintainable:** the owner is a beginner programmer. Plain TypeScript, few dependencies, comments on anything non-obvious, a README with exact setup steps.

## 3. Recommended stack (all free tiers)

| Part | Choice | Why |
|---|---|---|
| Frontend | Vite + vanilla TypeScript (no framework) | The reference is vanilla JS. Porting is a straight move. |
| PWA | `vite-plugin-pwa` | Manifest, service worker, install prompt |
| Auth + database | Supabase (Postgres + Row Level Security) | Free tier, email/Google login, each user sees only their rows |
| AI proxy | Supabase Edge Function `ai` (or a Cloudflare Worker) | Holds the AI key, rate-limits per user |
| Hosting | Vercel, Netlify or Cloudflare Pages | Free static hosting |
| Calendar sync | Google Calendar API via Google OAuth (Phase 3) | Matches today's setup |

If Claude Code thinks Firebase is simpler for a beginner, it can use Firebase (Auth, Firestore, Cloud Functions) instead. It should say so and keep the same data model.

## 4. AI provider: OpenAI-compatible, swappable

Every provider below accepts the OpenAI Chat Completions format, so one client works for all. Choose by environment variables only:

```
AI_BASE_URL   default https://api.x.ai/v1   (xAI / Grok)
AI_MODEL      a current Grok model id from docs.x.ai (cheap "fast" tier is enough)
AI_API_KEY    secret, server only
AI_FALLBACK_BASE_URL / AI_FALLBACK_MODEL / AI_FALLBACK_API_KEY   optional
```

Known OpenAI-compatible endpoints (verify current model ids and free limits before building):
- xAI Grok: `https://api.x.ai/v1`. **Not permanently free:** new accounts get promotional credits, then it is pay per token.
- Google Gemini: `https://generativelanguage.googleapis.com/v1beta/openai/` (has a free tier; free-tier prompts may be used for training)
- Groq: `https://api.groq.com/openai/v1` (free tier with daily limits)

Edge function `POST /ai`:
- Body: `{ task: "plan" | "rebalance" | "parse_change", input: {...} }`. The **server** builds the prompt from the task. The client never sends a raw prompt. This stops the key being used as a free general chatbot.
- Calls the provider with `response_format: {type:"json_object"}`, `temperature: 0.3`, and a timeout of about 30 s. On failure or rate limit, tries the fallback provider.
- Parses the JSON. Returns `{ ok:true, data }` or `{ ok:false, error }`.
- Rate limit: about 30 AI calls per user per day, stored in a table. Returns a friendly message when the limit is reached.
- Logs usage counts only, never the content.

The client must **validate everything the AI returns** before saving (see `validSessions` and the move filter in the reference). AI output is a suggestion the user previews and confirms. Nothing is saved without the user's tap.

### The three AI tasks (port the prompts from the reference)

1. **`plan`**: split an exam or deadline into study sessions. Input: goal (title, type, course, date, time), total hours wanted, topics and notes, other upcoming goals, and free hours left per day between the start and the due date (with busy days). Rules: never exceed a day's hours left, skip busy days, sessions 0.5–1.5 h, front-load the hardest topics, one timed practice near the end for exams, a light last day, short specific titles under 70 characters. Output: `{"summary": string, "sessions":[{"date":"YYYY-MM-DD","title":string,"hours":number}]}`
2. **`rebalance`** ("Feeling swamped?"): Input: days with capacity and planned hours, plus not-done items. Output: `{"message": string, "focus": string, "moves":[{"id":string,"to":"YYYY-MM-DD","reason":string}]}`. At most 6 moves. Only sessions move: never exams or deadlines, never before today, never on or after the item's due date, never onto a busy day.
3. **`parse_change`**: turn a typed schedule change ("no class Thursday", "142 exam moved to Friday 9am") into a structured change using the weekly classes and the goals list. Output matches the change form fields in the reference.

Tone in all prompts: calm, short sentences, plain words, no em dashes.

**Graceful without AI:** every AI feature has a non-AI path that already exists in the reference (for example "Quick spread"). If the AI is off or out of credits, the app still works fully.

## 5. Data model (keep these field names)

**`items`** (one table, `user_id` + RLS):

| Field | Type | Notes |
|---|---|---|
| id | text | client-generated id |
| type | text | `exam` · `deadline` · `milestone` · `session` · `event` · `block` · `change` |
| title, course, notes | text | notes up to 4000 characters, shown in a collapsible Details |
| date | `YYYY-MM-DD` | |
| time, end | `HH:MM` or empty | |
| hours | number | session length |
| done | bool | |
| parent | text | session → its exam or deadline id |
| created | number | ms timestamp |
| carryCount, missed[], carriedFrom | | carry-over of missed sessions ("behind" tracking) |
| changeKind, ref | | for `change` items (for example `cancel` + class id) |
| start | date | milestone progress start |
| gcalId | text | **new**: linked Google Calendar event id (Phase 3) |
| updated_at | timestamp | for sync conflicts |

**`settings`** (one row per user): name, commute, rushCommute, cookEat, lunch, dinner, dinnerLen, pomoStudy (90), pomoRest (30), restDay (0 = Sunday), restStart, restEnd, studyEnd ("24:00"), weekday hours, weekend hours, weekendStart, theme (`auto`/`light`/`dark`).

**`week`** (one row per user): `classes[]` with `{id, day 0–6, start, end, title, kind?}`, plus `wake` per weekday.

**Import:** the reference already saves to `localStorage["hinay-v1"]` as `{items, settings, week}`. Add an Import screen that accepts that JSON (or a file) so the owner can bring their existing data over.

## 6. Features to port (all exist in the reference)

- **Today:** greeting, milestone countdown card, accountability card ("On track" / behind), today's checklist with big tap targets, "Next 7 days" glasses, "Coming up" with progress bars, "Feeling swamped?" rebalance.
- **Calendar:** month grid. Each day fills from the bottom by planned ÷ available hours: sage = room to spare, amber = full, red-orange = too much. Plus a legend, per-day side panel, and chips for exams, deadlines and milestones.
- **Tasks:** subject chips → subject sheet (deadlines and exams, behind, sessions, done and past).
- **Sessions:** carry-over when missed with a "behind" note, pomodoro rhythm (1.5 h + 30 min rest), Sunday 2–4 PM protected rest, study ends by midnight.
- **Schedule changes:** cancel a class, make-up class, move an exam.
- **Theme:** light (beige) and dark (charcoal) tokens exactly as in the reference CSS (`Theme v2` and `Apple HIG pass` blocks), with an Auto/Light/Dark choice.
- **Accessibility floor:** 44 px tap targets, 17 px body text on phone, contrast 4.5:1 or better, visible focus, `prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast`. Bottom tab bar on phone, top tabs on desktop.

## 7. Google Calendar sync (Phase 3)

- Google OAuth with the `calendar.events` scope plus creating one calendar named "Hinay.".
- On create, update or delete of an item, mirror it to that calendar and store `gcalId`. Exams and deadlines get reminders 7, 3 and 1 day before. Sessions get a pop-up at the start.
- When a session is checked done, offer "remove from calendar" (setting: always / ask / never).
- Note: while the Google app is unverified, only up to 100 test users you add can use calendar sync. Fine for the owner and classmates.

## 8. Security and privacy checklist

- [ ] No API keys in client code or the git repo. Use `.env` in `.gitignore`, and secrets in the hosting dashboard.
- [ ] Supabase RLS on every table: `user_id = auth.uid()`.
- [ ] The AI proxy requires a logged-in user, checks the task name, caps input size, and rate-limits.
- [ ] A privacy note in Settings: which AI provider is used, and that plan details are sent to it when you use AI features.
- [ ] Every value from the AI or the database is rendered with `textContent` or escaped (the reference uses `esc()`).

## 9. Phases (stop after each and show the owner)

1. **Phase 1, the app works locally:** port the UI and logic to Vite + TS, store data in localStorage, import old data, build as a PWA. No login, no AI.
2. **Phase 2, accounts + AI:** Supabase auth and tables with RLS, sync, the edge function `ai` with Grok, and the three AI tasks with previews.
3. **Phase 3, Google Calendar sync.**
4. **Phase 4, polish:** offline caching, install prompt, optional Capacitor APK.

## 10. Done means

- Installs on an Android phone and opens without Claude.
- Two different accounts never see each other's data.
- With the AI key removed, every screen still works. AI buttons show a clear "AI is off" message.
- Contrast check passes in both themes. No horizontal scroll at 360 px width.
- The README lets a beginner deploy it from zero: accounts to create, env vars, and commands.
