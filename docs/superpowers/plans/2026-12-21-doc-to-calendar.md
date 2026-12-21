# Doc-to-Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web app that turns a photo or pasted text into Google Calendar events after a review step, and shows a month view of the real calendar.

**Architecture:** Express server keeps the Claude key and Google tokens. Pure modules (`events`, `ics`, `extract`) hold the logic and are unit-tested with `node:test`; `google.js` wraps OAuth and the Calendar API; a plain HTML/JS front end calls four JSON routes.

**Tech Stack:** Node 20+, `express`, `@anthropic-ai/sdk`, `googleapis`, `dotenv`, `node:test`. No build step.

**Spec:** `docs/2026-12-21-doc-to-calendar-design.md`

## Global Constraints

- Model id: `claude-sonnet-5-5`, image input, structured output via a forced tool call.
- Claude key and Google secrets only in `.env`; never sent to the browser.
- Server listens on `127.0.0.1` only.
- Nothing is saved to Google without an explicit "Add" click on the review screen.
- No year given: next upcoming occurrence, flagged `yearAssumed`. No time given: all-day event. Timezone: the browser's (sent with each request).
- Images resized client-side to max 1600px on the long side before upload.
- Google refresh token stored in `data/tokens.json` (gitignored).
- Not a git repo: skip commit steps.

## Review Focus

- Event with no time: all-day, Google end date is exclusive (`date + 1 day`), including month/year rollover (Dec 31 to Jan 1).
- End time at or before start time (e.g. 10pm to 1am): end rolls to next day; no end time: 1 hour default.
- Text/photo with zero events: UI says "no events found", does not crash or offer Add.
- Text or photo with several events: all listed, each editable and addable separately.
- Not signed in to Google or token revoked: Add returns 401, UI shows the sign-in button instead of a generic error.
- Non-image upload or oversize body: rejected with a readable message.
- `.ics` text escaping: commas, semicolons, newlines in title/location/notes.

---

### Task 1: Scaffold, event mapper, ICS

**Files:**
- Create: `package.json`, `.gitignore`, `.env.example`, `lib/events.js`, `lib/ics.js`
- Test: `test/events.test.js`, `test/ics.test.js`

**Interfaces:**
- Produces:
  - `type Ev = {title: string, date: string /*YYYY-MM-DD*/, startTime: string|null /*HH:MM*/, endTime: string|null, location: string, notes: string, yearAssumed: boolean}`
  - `toGoogleEvent(ev: Ev, timeZone: string) -> object` (Calendar API resource: `summary`, `location`, `description`, and `start`/`end` as `{date}` for all-day or `{dateTime, timeZone}` otherwise; `dateTime` is local wall time without offset, `YYYY-MM-DDTHH:MM:00`)
  - `toIcs(events: Ev[]) -> string` (VCALENDAR, CRLF line endings, floating local times, all-day as `VALUE=DATE`)

- [ ] **Step 1: Write failing tests** in `test/events.test.js`: timed event 18:00 no end -> end `T19:00:00`; end `01:00` with start `22:00` -> end date next day; no time -> `start.date == date`, `end.date == next day`; `2026-12-31` all-day -> end `2027-01-01`; `2026-02-28` all-day -> end `2026-03-01`. In `test/ics.test.js`: title `Lunch, with; Bob\nok` emits `SUMMARY:Lunch\, with\; Bob\nok` (literal backslash-n); output starts `BEGIN:VCALENDAR` and uses `\r\n`.
- [ ] **Step 2: Run** `node --test` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** both modules. Do date math with UTC `Date` on the date string to avoid local-timezone drift. Create `package.json` (`"type":"commonjs"`, scripts `start`, `test`: `node --test`), install deps, `.env.example` with `ANTHROPIC_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PORT=3000`.
- [ ] **Step 4: Run** `node --test` — Expected: PASS.

### Task 2: Extraction

**Files:**
- Create: `lib/extract.js`
- Test: `test/extract.test.js`

**Interfaces:**
- Consumes: `Ev` from Task 1.
- Produces: `extractEvents({client, text?, imageBase64?, mediaType?, today: string /*YYYY-MM-DD*/, timeZone: string}) -> Promise<Ev[]>`. `client` is an Anthropic SDK instance (injectable). Returns `[]` when the model finds nothing. Throws `Error('Provide text or an image')` when both are missing.

- [ ] **Step 1: Write failing tests** with a fake `client.messages.create` returning a `tool_use` block: (a) two events returned -> array of two normalized `Ev`s; (b) `events: []` -> `[]`; (c) neither text nor image -> rejects with the message above; (d) request sent uses model `claude-sonnet-5-5` and `tool_choice` forcing the `record_events` tool; with an image, the content includes an `image` block with the base64 data; (e) a missing optional field comes back as `null`/`''`, never `undefined`.
- [ ] **Step 2: Run** `node --test test/extract.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `extractEvents`. The prompt includes `today` and `timeZone` and states the year and time rules from Global Constraints; tool `record_events` takes `{events: [{title, date, startTime, endTime, location, notes, yearAssumed}]}`.
- [ ] **Step 4: Run** — Expected: PASS.

### Task 3: Google auth and Calendar

**Files:**
- Create: `lib/google.js`

**Interfaces:**
- Consumes: `toGoogleEvent` from Task 1.
- Produces:
  - `authUrl() -> string`; `handleCallback(code: string) -> Promise<void>` (saves tokens to `data/tokens.json`)
  - `isSignedIn() -> boolean`
  - `createEvent(ev: Ev, timeZone: string) -> Promise<{id: string, htmlLink: string}>`
  - `listEvents(year: number, month: number /*1-12*/, timeZone: string) -> Promise<{id,title,date,startTime|null}[]>`
  - Both calendar functions throw an error with `.code = 'NOT_SIGNED_IN'` when no token or the refresh fails with `invalid_grant`.

- [ ] **Step 1: Implement** with `googleapis` OAuth2 client, scope `https://www.googleapis.com/auth/calendar.events`, `access_type: 'offline'`, `prompt: 'consent'`, redirect `http://localhost:3000/auth/callback`, calendar `primary`. Persist refreshed tokens via the client's `tokens` event.
- [ ] **Step 2: Verify by hand** in Task 6 (needs real Google credentials; no unit test).

### Task 4: Server routes

**Files:**
- Create: `server.js`
- Test: `test/server.test.js`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces JSON routes: `GET /api/status -> {signedIn: boolean}`; `GET /auth/google` (redirect), `GET /auth/callback`; `POST /api/extract {text?, imageBase64?, mediaType?, timeZone} -> {events: Ev[]}`; `POST /api/events {event: Ev, timeZone} -> {id, htmlLink}` (401 `{error:'NOT_SIGNED_IN'}` when signed out); `GET /api/calendar?year=&month=&timeZone= -> {events}`; `POST /api/ics {events} -> text/calendar`. `module.exports = {createApp(deps)}` takes injectable `{anthropic, google}` and `server.js` starts listening on `127.0.0.1` only when run directly. JSON body limit 8mb; `mediaType` must be `image/jpeg|png|webp|gif`, else 400 `{error}`.

- [ ] **Step 1: Write failing tests** against `createApp` with fakes (use `http` + `fetch`): extract with bad `mediaType` -> 400; extract with neither field -> 400; `POST /api/events` when fake google throws `NOT_SIGNED_IN` -> 401; `POST /api/ics` returns `text/calendar` and starts with `BEGIN:VCALENDAR`.
- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement.** **Step 4: Run** — Expected: PASS.

### Task 5: Front end

**Files:**
- Create: `public/index.html`, `public/app.js`, `public/style.css`

**Interfaces:**
- Consumes: Task 4 routes. Browser timezone from `Intl.DateTimeFormat().resolvedOptions().timeZone`.

- [ ] **Step 1: Build the page**: a file input (`accept="image/*"`, `capture` for phones) and a textarea with an "Extract" button; header shows Google sign-in link or "Signed in" from `/api/status`.
- [ ] **Step 2: Resize** chosen images on a canvas to max 1600px, export JPEG 0.85, send base64 without the data-URL prefix.
- [ ] **Step 3: Review list**: one card per event with editable fields (title, date, start, end, location, notes), an "assumed year" warning when `yearAssumed`, and per-card "Add to Google Calendar" and "Download .ics" buttons. Empty result shows "No events found". A 401 shows the sign-in prompt. Successful add shows a link to `htmlLink` and refreshes the month view.
- [ ] **Step 3b: Month view**: 7-column grid for the current month with prev/next, events from `/api/calendar`, today highlighted.
- [ ] **Step 4: Verify by hand** in Task 6.

### Task 6: README and end-to-end check

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README**: Google Cloud steps (create project, enable Calendar API, OAuth consent "Internal" for the Workspace, Web client with redirect `http://localhost:3000/auth/callback`), where to put keys in `.env`, `npm install`, `npm start`, open `http://localhost:3000`.
- [ ] **Step 2: Run** `npm test` — Expected: all pass.
- [ ] **Step 3: Manual check** with real keys: paste "Youth night Friday Jan 9 at 6:30pm in the fellowship hall" -> review shows Jan 9 18:30, add, event appears in Google Calendar and the month view; photo of a flyer works the same; sign out (delete `data/tokens.json`) and Add shows the sign-in prompt.
