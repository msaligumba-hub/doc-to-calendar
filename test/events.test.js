import test from 'node:test';
import assert from 'node:assert/strict';
import { toGoogleEvent } from '../lib/events.js';

const base = { title: 'T', date: '2026-01-09', startTime: null, endTime: null, location: '', notes: '', yearAssumed: false };

test('timed event without end gets 1 hour', () => {
  const g = toGoogleEvent({ ...base, startTime: '18:00' }, 'America/Chicago');
  assert.equal(g.start.dateTime, '2026-01-09T18:00:00');
  assert.equal(g.end.dateTime, '2026-01-09T19:00:00');
  assert.equal(g.start.timeZone, 'America/Chicago');
});
test('end before start rolls to next day', () => {
  const g = toGoogleEvent({ ...base, startTime: '22:00', endTime: '01:00' }, 'UTC');
  assert.equal(g.end.dateTime, '2026-01-10T01:00:00');
});
test('start 23:30 no end crosses midnight', () => {
  const g = toGoogleEvent({ ...base, startTime: '23:30' }, 'UTC');
  assert.equal(g.end.dateTime, '2026-01-10T00:30:00');
});
test('no time is all-day with exclusive end', () => {
  const g = toGoogleEvent(base, 'UTC');
  assert.deepEqual(g.start, { date: '2026-01-09' });
  assert.deepEqual(g.end, { date: '2026-01-10' });
});
test('all-day rolls over year and month', () => {
  assert.equal(toGoogleEvent({ ...base, date: '2026-12-31' }, 'UTC').end.date, '2027-01-01');
  assert.equal(toGoogleEvent({ ...base, date: '2026-02-28' }, 'UTC').end.date, '2026-03-01');
});

test('no reminder field leaves calendar default', () => {
  assert.equal('reminders' in toGoogleEvent({ ...base, startTime: '18:00' }, 'UTC'), false);
});
test('numeric reminder becomes a popup override', () => {
  const g = toGoogleEvent({ ...base, startTime: '18:00', reminder: 30 }, 'UTC');
  assert.deepEqual(g.reminders, { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] });
});
test('reminder 0 is kept (at start time)', () => {
  assert.equal(toGoogleEvent({ ...base, startTime: '18:00', reminder: 0 }, 'UTC').reminders.overrides[0].minutes, 0);
});
test('reminder none removes all reminders', () => {
  assert.deepEqual(toGoogleEvent({ ...base, reminder: 'none' }, 'UTC').reminders, { useDefault: false, overrides: [] });
});
test('garbage reminder is ignored', () => {
  for (const r of [-5, NaN, 99999, 'soon']) assert.equal('reminders' in toGoogleEvent({ ...base, reminder: r }, 'UTC'), false);
});
