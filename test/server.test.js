const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

async function withApp(deps, fn) {
  const srv = createApp(deps).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try { await fn(base); } finally { srv.close(); }
}
const post = (base, p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const deps = {
  anthropic: { messages: { create: async () => ({ content: [{ type: 'tool_use', name: 'record_events', input: { events: [] } }] }) } },
  google: { isSignedIn: () => false, createEvent: async () => { throw Object.assign(new Error('x'), { code: 'NOT_SIGNED_IN' }); }, listEvents: async () => [] },
};

test('bad mediaType -> 400', () => withApp(deps, async (b) => {
  const r = await post(b, '/api/extract', { imageBase64: 'QUJD', mediaType: 'application/pdf', timeZone: 'UTC' });
  assert.equal(r.status, 400);
}));
test('no text or image -> 400', () => withApp(deps, async (b) => {
  assert.equal((await post(b, '/api/extract', { timeZone: 'UTC' })).status, 400);
}));
test('empty extraction -> events []', () => withApp(deps, async (b) => {
  const r = await post(b, '/api/extract', { text: 'hello', timeZone: 'UTC' });
  assert.deepEqual(await r.json(), { events: [] });
}));
test('add when signed out -> 401 NOT_SIGNED_IN', () => withApp(deps, async (b) => {
  const r = await post(b, '/api/events', { event: { title: 'a', date: '2026-01-01' }, timeZone: 'UTC' });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error, 'NOT_SIGNED_IN');
}));
test('ics endpoint', () => withApp(deps, async (b) => {
  const r = await post(b, '/api/ics', { events: [{ title: 'a', date: '2026-01-01', startTime: null, endTime: null }] });
  assert.match(r.headers.get('content-type'), /text\/calendar/);
  assert.ok((await r.text()).startsWith('BEGIN:VCALENDAR'));
}));
