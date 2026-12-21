import test from 'node:test';
import assert from 'node:assert/strict';
import { extractEvents } from '../lib/extract.js';

const fake = (events, ok = true, status = 200) => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok, status, json: async () => (ok ? { content: [{ type: 'tool_use', name: 'record_events', input: { events } }] } : { error: { message: 'bad key' } }) };
  };
  return { calls, fetchImpl };
};
const opts = { apiKey: 'k', today: '2026-12-21', timeZone: 'America/Chicago' };

test('two events normalized', async () => {
  const f = fake([{ title: 'A', date: '2026-01-09', startTime: '18:30' }, { title: 'B', date: '2026-01-10' }]);
  const r = await extractEvents({ ...f, text: 'x', ...opts });
  assert.equal(r.length, 2);
  assert.deepEqual(r[1], { title: 'B', date: '2026-01-10', startTime: null, endTime: null, location: '', notes: '', yearAssumed: false });
});
test('no events -> []', async () => {
  assert.deepEqual(await extractEvents({ ...fake([]), text: 'hi', ...opts }), []);
});
test('neither text nor image rejects', async () => {
  await assert.rejects(() => extractEvents({ ...fake([]), ...opts }), /Provide text or an image/);
});
test('missing key rejects before any request', async () => {
  const f = fake([]);
  await assert.rejects(() => extractEvents({ ...f, text: 'x', ...opts, apiKey: '' }), /Claude API key/);
  assert.equal(f.calls.length, 0);
});
test('request shape with image', async () => {
  const f = fake([]);
  await extractEvents({ ...f, imageBase64: 'QUJD', mediaType: 'image/jpeg', ...opts });
  const { url, init, body } = f.calls[0];
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.equal(init.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(init.headers['x-api-key'], 'k');
  assert.equal(body.model, 'claude-sonnet-5-5');
  assert.deepEqual(body.tool_choice, { type: 'auto' });
  assert.equal(body.tools[0].name, 'record_events');
  assert.ok(body.messages[0].content.some((b) => b.type === 'image' && b.source.data === 'QUJD'));
});
test('events with no title or bad date are dropped', async () => {
  const r = await extractEvents({ ...fake([{ title: '', date: '2026-01-01' }, { title: 'ok', date: 'soon' }]), text: 'x', ...opts });
  assert.deepEqual(r, []);
});
test('API error surfaces its message', async () => {
  await assert.rejects(() => extractEvents({ ...fake([], false, 401), text: 'x', ...opts }), /bad key/);
});

test('reply without the tool call is an error, not "no events"', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'Sorry' }] }) });
  await assert.rejects(() => extractEvents({ fetchImpl, text: 'x', ...opts }), /did not return/);
});
