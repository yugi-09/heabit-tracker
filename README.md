# I'LL DO IT NOW.

A monthly habit, sleep, goal and notes planner for every month from **January 2027 through December 2100**, with Supabase Auth accounts and monthly plans stored in SQLite.

Each month is a single "paper ledger" sheet: a MONTH / NAME / FOCUS header, a **Habits / Days** grid (10 editable habits × 1–31 day columns), a **Sleep / Days** grid (9, 8, 7, 6 or 5 hours per night), ruled **Notes**, and four **Monthly goals** (expandable to eight). Day columns, weekday headers, "today" highlights and stats adapt automatically to 28, 29, 30 or 31 day months, including leap years.

Any month can be exported from the **Export** sheet as a one-page A4 landscape PDF or sent straight to the printer, and the interface uses translucent materials, spring-like press feedback and interruptible transitions that respect reduced-motion and reduced-transparency settings.

## Requirements

- **Node.js 22.5 or newer** (built and tested on Node 26). The app uses the built-in `node:sqlite` module, so there is nothing to `npm install` — zero runtime dependencies.
- A modern browser (Chrome, Edge, Firefox, Safari).

## Run it

```powershell
# from D:\heabit
npm start
```

Open <http://127.0.0.1:3000>. Create an account, and the planner opens on the current month (or January 2027 if your clock is earlier than that).

Other scripts:

```powershell
npm run dev    # start with node --watch (restarts on file changes)
npm test       # run the calendar, validation, API and security test suites
```

Encountering `EADDRINUSE`? Another server is already on port 3000 — see `PORT` below.

## Configuration

Configuration is loaded from process environment variables or the local `.env` file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port the HTTP server listens on. |
| `HOST` | `127.0.0.1` | Interface to bind. Use `0.0.0.0` to accept connections from other devices on your network. |
| `DB_PATH` | `data/heabit.db` | SQLite database file. Created along with its folder on first start. Use `:memory:` for an ephemeral database. |
| `SUPABASE_URL` | none | Supabase project base URL, for example `https://<project-ref>.supabase.co`. |
| `SUPABASE_PUBLISHABLE_KEY` | none | Supabase publishable/anon key. Safe for browser use with RLS enabled. |

PowerShell example:

```powershell
$env:PORT='3001'; $env:HOST='0.0.0.0'; $env:DB_PATH='D:\data\heabit.db'; npm start
```

## What you can do

- **Two-step login.** Enter your email first. If it belongs to an account, you get the password step ("Welcome back, {first name}."). If not, the page switches to **Create account** with a notice and the email already filled in. Trying to register an existing email jumps you back to the password step instead.
- **Every month, every year.** Pick a year from 2027–2100, use the month strip, or step with the arrows / `Today` button. Invalid or out-of-range URLs fall back gracefully, and the previous/next arrows disable at January 2027 and December 2100.
- **Habits / Days.** Name up to 10 habits. A row unlocks as soon as it has a name; ticks are saved per day. Clearing a name keeps the row unlockable while it still has check-ins, so ticks never get trapped.
- **Sleep / Days.** One choice per night — 9, 8, 7, 6 or 5 hours. Click the same cell again to clear it.
- **Notes.** Up to 5,000 characters on a ruled sheet.
- **Monthly goals.** Four goal rows by default; add up to eight. Tick them off as you go.
- **Live stats.** Consistency ring (completed check-ins ÷ total possible check-ins for active habits), active habit count, goals hit, and average sleep update as you type and click.
- **Autosave.** Changes save automatically about 650 ms after you stop typing. The top-bar pill shows Saving / Saved / Unsaved changes / Save failed — Retry. If a save fails, navigation and logout pause until it succeeds, and leaving the page prompts first.
- **Export & print.** The **Export** button opens a sheet with a live preview of the month's progress report. It always fits on **one A4 landscape page** and includes the header (month, name, focus), four summary stats, the full habits grid, the sleep chart with its breakdown, notes and all goals. **Download PDF** saves `heabit-progress-<month>-<year>.pdf` (for example `heabit-progress-january-2027.pdf`); **Print** opens the browser print dialog with a print-ready copy; `Ctrl+P` / `Cmd+P` prints the same report. Everything is drawn and encoded in the browser, so exporting works offline and needs no extra server route. The report reflects unsaved edits too — opening Export flushes any pending save.
- **Works on phones.** Sticky habit labels, horizontally scrollable day grids, a compact top bar and a bottom-sheet export dialog, all down to 320 px wide.
- **Your account.** The top bar shows your avatar and name (plus email where there is room). Hover the avatar for both, or press Log out — that clears the session cookie and deletes the server-side session.

## Where data lives

Authentication users and profiles live in Supabase Auth and `public.profiles`. Monthly plans live in one SQLite file (`data/heabit.db` by default), created automatically on first run:

- `monthly_plans` — one row per Supabase UUID, year and month, with the validated plan as JSON and `created_at` / `updated_at` timestamps.
- Supabase Auth stores passwords and sessions; the browser client persists the session and refreshes access tokens.
- `public.profiles` — one row per auth user, with `email`, `full_name`, timestamps, RLS policies, and auth-user sync triggers.

To back up your planner, copy `data/heabit.db` while the server is stopped. To start fresh, stop the server and delete the file.

## HTTP API

All request and response bodies are JSON. Plan routes require a valid session cookie.

| Method & path | Result |
| --- | --- |
| `POST /api/auth/check-email` | `{ exists: false }` or `{ exists: true, firstName }`. |
| `POST /api/auth/register` | `201 { user }` + session cookie. `409 EMAIL_TAKEN` if the email exists. |
| `POST /api/auth/login` | `200 { user }` + session cookie. `404 ACCOUNT_NOT_FOUND`, `401 INVALID_PASSWORD`. |
| `POST /api/auth/logout` | `204`, clears cookie and deletes the session. |
| `GET /api/auth/me` | `{ user: { id, name, email, createdAt } }` or `401 UNAUTHENTICATED`. |
| `GET /api/plans/:year/:month` | The saved plan, or defaults for an untouched month (`name` = account name, `updatedAt: null`). |
| `PUT /api/plans/:year/:month` | Validates, trims and saves the plan; returns the stored plan. `422 INVALID_PLAN` with per-field errors when invalid. |

Plan shape:

```json
{
  "name": "Priya Sharma",
  "focus": "Show up.",
  "habits": [{ "name": "Drink 2L water", "done": [true, false, "..."] }],
  "sleep": [8, 7, null, "..."] ,
  "notes": "January wins: ...",
  "goals": [{ "text": "Read 4 books", "done": false }]
}
```

- `habits` always has 10 entries, `goals` 4–8, `sleep` one entry per day (`null` or 5–9), and `done` arrays have exactly `days` booleans, where `days` comes from the calendar for that year and month.
- Length limits: name 80, focus 60, habit name 80, notes 5,000, goal text 160. Account: name 60, email 254, password 8–128 characters.

## Security notes

- Passwords are hashed with scrypt (random 16-byte salt, `N=16384, r=8, p=1`) and compared in constant time. Raw passwords are never stored or logged.
- Session cookies are `HttpOnly`, `SameSite=Lax`, `Path=/`, 30-day expiry, and are set `Secure` when `SECURE_COOKIES=1`.
- Mutating `/api/*` requests require `Content-Type: application/json` and a same-origin `Origin` / `Sec-Fetch-Site`, which blocks simple cross-site form posts.
- Auth endpoints are rate-limited per client address (check-email 60, login 30 per 5 minutes, register 20 per 15 minutes) and answer `429` with `Retry-After`.
- Pages send a strict Content-Security-Policy (no inline scripts), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and a restrictive `Permissions-Policy`.
- Static files are served from `public/` only, with path-traversal protection. Plans are scoped by user id, so one account can never read or write another's months.
- Validation runs twice: in the browser for immediate feedback, and on the server, which is the source of truth.

The rate limiter keeps counters in memory, so they reset on restart and are per process. There is no password-reset or email-verification flow — this is a self-contained personal planner, not a multi-tenant auth service.

## Project layout

```
heabit/
├─ package.json            scripts + zero dependencies
├─ src/
│  ├─ server.js            reads env vars, starts the HTTP server, graceful shutdown
│  ├─ app.js               routing, API handlers, static files, headers, rate limits
│  ├─ auth.js              scrypt hashing, input validation, session helpers
│  ├─ db.js                node:sqlite schema and queries (users, sessions, plans)
│  └─ plans.js             plan validation, calendar helpers, default plan
├─ public/
│  ├─ index.html           login / register page
│  ├─ app.html             monthly dashboard
│  ├─ 404.html             friendly not-found page
│  ├─ favicon.svg
│  ├─ css/                 base.css (tokens, motion, materials), auth.css, app.css,
│  │                       tracker.css (tables, responsive, print), export.css (export sheet)
│  ├─ js/
│  │  ├─ calendar.js       shared pure helpers (days, weekdays, stats, initial view)
│  │  ├─ auth.js           two-step login / registration UI
│  │  ├─ dashboard.js      dashboard state, tables, autosave, wiring
│  │  ├─ export.js         export sheet controller (preview, PDF, print)
│  │  ├─ pdf.js            minimal single-page PDF writer (pure JS, embeds the JPEG)
│  │  ├─ report-model.js   pure report data model, date label and filename
│  │  ├─ report-draw.js    canvas report primitives, header and stats
│  │  ├─ report-tables.js  canvas report habits grid and sleep card
│  │  └─ report-canvas.js  canvas report notes, goals, footer and composition
│  └─ fonts/               self-hosted Bricolage Grotesque, DM Sans, DM Mono (+ OFL licences)
└─ tests/
   ├─ plans.test.js        calendar, leap years, validation, stats, default view
   ├─ api.test.js          pages, auth flow, sessions, hardening, plan persistence, privacy
   └─ report.test.js       report model, filenames, PDF structure and xref offsets
```

## Tests

`npm test` runs the Node test runner against the unit, report and HTTP suites (39 tests). The API tests boot the real server on an ephemeral port with an in-memory database, and cover:

- static pages, security headers and 404 handling (including path traversal)
- register → session → logout, cookie flags, session expiry after its TTL
- check-email case-insensitivity, duplicate registration, login success and failure
- JSON/content-type/origin requirements and per-client rate limits
- default plans and day counts across 2027–2100 (including 28/29/30/31 day months)
- save/trim/reload, month and year isolation, field-level validation failures
- cross-account privacy

The report tests run in plain Node (no browser) and cover the report data model for 28-, 29-, 30- and 31-day months, filenames, date labels, and the PDF writer's header, page geometry, embedded JPEG, metadata escaping, `startxref` and per-object xref offsets.

## How the export works

- The report is composed on an offscreen `<canvas>` at 1684 × 1191 logical units (A4 landscape at 2×). The preview uses a 1.25× render, the PDF a 2× render (3368 × 2382) and the print copy a 1.5× render.
- `pdf.js` wraps the 2× JPEG in a hand-built PDF 1.4 file: six objects (catalog, pages, page, image XObject with `/DCTDecode`, content stream and info dictionary), an xref table and trailer. The JPEG is embedded as-is, so PDFs are typically 0.5–1 MB.
- The print stylesheet hides the whole app and prints only the pre-rendered `#printReport` image at full page, so the result stays on one page in every browser. The image is refreshed in the background (debounced) after edits and again on `beforeprint`.
- Long inputs are handled: habit names and the header name/focus are ellipsized to fit, notes wrap (including unbroken strings) and clip with an ellipsis at the page limit, and up to eight long goals shrink their type size so every goal still fits on the single page.

## Good to know

- Years are supported from **2027 through 2100**. Dates outside that range are rejected by the API and clamped by the dashboard.
- The "Today" highlight and default view use the browser's local date. If the local date is before 2027 the dashboard opens on January 2027, and after 2100 it opens on December 2100.
- Fonts are bundled locally, so the app works without internet access.
