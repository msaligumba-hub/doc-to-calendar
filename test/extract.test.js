const test = require('node:test');
const assert = require('node:assert/strict');
const { extractEvents } = require('../lib/extract');

const fake = (events) => {
  const calls = [];
  return { calls, messages: { create: async (args) => { calls.push(args); return { content: [{ type: 'tool_use', name: 'record_events', input: { events } }] }; } } };
};
const opts = { today: '2026-12-21', timeZone: 'America/Chicago' };

test('two events normalized', async () => {
  const c = fake([{ title: 'A', date: '2026-01-09', startTime: '18:30' }, { title: 'B', date: '2026-01-10' }]);
  const r = await extractEvents({ client: c, text: 'x', ...opts });
  assert.equal(r.length, 2);
  assert.deepEqual(r[1], { title: 'B', date: '2026-01-10', startTime: null, endTime: null, location: '', notes: '', yearAssumed: false });
});
test('no events -> []', async () => {
  assert.deepEqual(await extractEvents({ client: fake([]), text: 'hi', ...opts }), []);
});
test('neither text nor image rejects', async () => {
  await assert.rejects(() => extractEvents({ client: fake([]), ...opts }), /Provide text or an image/);
});
test('request shape with image', async () => {
  const c = fake([]);
  await extractEvents({ client: c, imageBase64: 'QUJD', mediaType: 'image/jpeg', ...opts });
  const req = c.calls[0];
  assert.equal(req.model, 'claude-sonnet-5-5');
  assert.deepEqual(req.tool_choice, { type: 'tool', name: 'record_events' });
  assert.ok(req.messages[0].content.some((b) => b.type === 'image' && b.source.data === 'QUJD'));
});
test('events with no title or bad date are dropped', async () => {
  const r = await extractEvents({ client: fake([{ title: '', date: '2026-01-01' }, { title: 'ok', date: 'soon' }]), text: 'x', ...opts });
  assert.deepEqual(r, []);
});
