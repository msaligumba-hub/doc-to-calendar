const test = require('node:test');
const assert = require('node:assert/strict');
const { toGoogleEvent } = require('../lib/events');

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
