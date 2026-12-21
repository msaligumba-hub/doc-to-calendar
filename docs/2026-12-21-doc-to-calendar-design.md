# Doc-to-Calendar web app: short design

## Intent
Mark gets event info on paper and in messages and copies it into Google Calendar by hand. The app removes that step: snap a photo or paste text, check the result, one tap adds it to Google Calendar (phone and laptop sync on their own).

## Goals
- Input 1: photo of a document (phone camera or file upload).
- Input 2: pasted message text.
- Claude (vision) extracts events: title, date, start/end time, location, notes.
- Review screen with editable fields before anything is saved.
- "Add to Google Calendar" creates the event through the Google Calendar API.
- Month view inside the app showing the real calendar (read from Google), so the schedule is plotted.
- `.ics` download as a fallback.

## Non-goals
Multiple users, accounts, a database, recurring-event rules, editing or deleting existing events, reminders, native app.

## Anti-goals
- A misread date silently landing on the calendar (hence the review step; nothing saves without a tap).
- The Claude API key reaching the browser.

## Constraints
- Needs a Claude API key (billed per use, separate from a Claude subscription) and a Google Cloud OAuth client (Calendar API on; Workspace "Internal" app avoids review).
- Runs on Mark's computer first. Phone access later needs hosting (not in this version).

## Approaches considered
- **A. Node server + Google sign-in + Claude extraction (chosen by Mark).**
- B. `.ics` only, no Google setup: less setup, but extra tap and no real schedule view.
- C. Browser-only: exposes the API key. Rejected.

## Decided with Mark
Google Calendar, option A, two inputs (photo, pasted text), review before save.

## My calls (Mark can change)
- Node + Express server, plain HTML/JS front end, no build step.
- Model `claude-sonnet-5-5` with image input; returns structured JSON, possibly several events per input.
- No year given: pick the next upcoming occurrence and flag it in the review screen. No time given: all-day event. Timezone: the browser's.
- Google refresh token stored in a local file on the server; key and OAuth secrets in `.env`; server listens on localhost only.
- Month view: simple grid built from `events.list`, current month with prev/next.
- Image resized client-side (max ~1600px) before upload to keep requests small.
- One small test: the extraction-JSON-to-Calendar-event mapper (dates, all-day, missing year).

## Left to the builder
Exact file layout, styling, error messages, README with Google Cloud setup steps.
