const test = require('node:test');
const assert = require('node:assert/strict');
const { toIcs } = require('../lib/ics');

const ev = { title: 'Lunch, with; Bob\nok', date: '2026-01-09', startTime: '12:00', endTime: '13:00', location: 'Hall, A', notes: '', yearAssumed: false };

test('escapes commas, semicolons, newlines', () => {
  const s = toIcs([ev]);
  assert.ok(s.includes('SUMMARY:Lunch\\, with\; Bob\\nok'));
  assert.ok(s.includes('LOCATION:Hall\\, A'));
});
test('structure and CRLF', () => {
  const s = toIcs([ev]);
  assert.ok(s.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(s.includes('DTSTART:20260109T120000\r\n'));
  assert.ok(s.trimEnd().endsWith('END:VCALENDAR'));
});
test('all-day uses VALUE=DATE', () => {
  const s = toIcs([{ ...ev, startTime: null, endTime: null }]);
  assert.ok(s.includes('DTSTART;VALUE=DATE:20260109'));
  assert.ok(s.includes('DTEND;VALUE=DATE:20260110'));
});
