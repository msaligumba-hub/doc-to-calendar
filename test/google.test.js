import test from 'node:test';
import assert from 'node:assert/strict';
import { createGoogle } from '../lib/google.js';

const memStore = (init) => { const m = new Map(init); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const tok = (exp) => [['g_token', JSON.stringify({ value: 'T', exp })]];

test('not signed in -> NOT_SIGNED_IN, no request', async () => {
  let n = 0;
  const g = createGoogle({ clientId: 'c', store: memStore(), fetchImpl: async () => { n++; } });
  await assert.rejects(() => g.createEvent({ title: 'a', date: '2026-01-01' }, 'UTC'), { code: 'NOT_SIGNED_IN' });
  assert.equal(n, 0);
});
test('expired token counts as signed out', () => {
  assert.equal(createGoogle({ clientId: 'c', store: memStore(tok(Date.now() - 1)) }).isSignedIn(), false);
});
test('createEvent posts mapped event with bearer token', async () => {
  let seen;
  const g = createGoogle({ clientId: 'c', store: memStore(tok(Date.now() + 3600e3)), fetchImpl: async (u, i) => { seen = { u, i }; return { ok: true, status: 200, json: async () => ({ id: '1', htmlLink: 'L' }) }; } });
  const r = await g.createEvent({ title: 'a', date: '2026-01-09', startTime: '18:00' }, 'UTC');
  assert.deepEqual(r, { id: '1', htmlLink: 'L', account: '' });
  assert.equal(seen.i.headers.authorization, 'Bearer T');
  assert.equal(JSON.parse(seen.i.body).start.dateTime, '2026-01-09T18:00:00');
});
test('401 clears token and throws NOT_SIGNED_IN', async () => {
  const store = memStore(tok(Date.now() + 3600e3));
  const g = createGoogle({ clientId: 'c', store, fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
  await assert.rejects(() => g.listEvents(2026, 1, 'UTC'), { code: 'NOT_SIGNED_IN' });
  assert.equal(store.getItem('g_token'), null);
});
test('listEvents maps timed and all-day', async () => {
  const items = [{ id: 'a', summary: 'X', start: { dateTime: '2026-01-09T18:30:00-06:00' } }, { id: 'b', start: { date: '2026-01-10' } }];
  const g = createGoogle({ clientId: 'c', store: memStore(tok(Date.now() + 3600e3)), fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ items }) }) });
  assert.deepEqual(await g.listEvents(2026, 1, 'America/Chicago'), [
    { id: 'a', title: 'X', date: '2026-01-09', startTime: '18:30' },
    { id: 'b', title: '(no title)', date: '2026-01-10', startTime: null },
  ]);
});

test('sign-in always shows the account chooser', async () => {
  let cfg;
  const gis = () => ({ accounts: { oauth2: { initTokenClient: (c) => { cfg = c; return { requestAccessToken: () => c.callback({ access_token: 'X', expires_in: 3600 }) }; } } } });
  const store = memStore();
  await createGoogle({ clientId: 'c', store, gis }).signIn();
  assert.equal(cfg.prompt, 'select_account');
  assert.equal(JSON.parse(store.getItem('g_token')).value, 'X');
});

test('silentSignIn asks Google for no prompt', async () => {
  let cfg;
  const gis = () => ({ accounts: { oauth2: { initTokenClient: (c) => { cfg = c; return { requestAccessToken: () => c.callback({ access_token: 'X', expires_in: 3600 }) }; } } } });
  await createGoogle({ clientId: 'c', store: memStore(), gis }).silentSignIn();
  assert.equal(cfg.prompt, 'none');
});
test('silent sign-in failure rejects, not hangs', async () => {
  const gis = () => ({ accounts: { oauth2: { initTokenClient: (c) => ({ requestAccessToken: () => c.error_callback({ type: 'popup_failed_to_open' }) }) } } });
  await assert.rejects(() => createGoogle({ clientId: 'c', store: memStore(), gis }).silentSignIn(), /popup_failed_to_open/);
});

test('sign-in passes an account hint', async () => {
  let cfg;
  const gis = () => ({ accounts: { oauth2: { initTokenClient: (c) => { cfg = c; return { requestAccessToken: () => c.callback({ access_token: 'X', expires_in: 3600 }) }; } } } });
  await createGoogle({ clientId: 'c', store: memStore(), gis }).signIn('select_account', 'me@example.com');
  assert.equal(cfg.hint, 'me@example.com');
});
test('two accounts keep separate tokens', async () => {
  const store = memStore();
  const gis = (t) => () => ({ accounts: { oauth2: { initTokenClient: (c) => ({ requestAccessToken: () => c.callback({ access_token: t, expires_in: 3600 }) }) } } });
  const a = createGoogle({ clientId: 'c', store, gis: gis('A') });
  const b = createGoogle({ clientId: 'c', store, tokenKey: 'g_token2', gis: gis('B') });
  await a.signIn(); await b.signIn();
  assert.equal(JSON.parse(store.getItem('g_token')).value, 'A');
  assert.equal(JSON.parse(store.getItem('g_token2')).value, 'B');
  b.signOut();
  assert.equal(a.isSignedIn(), true);
  assert.equal(b.isSignedIn(), false);
});
test('createEvent reports which account it landed on', async () => {
  const g = createGoogle({ clientId: 'c', store: memStore(tok(Date.now() + 3600e3)), fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ id: '1', htmlLink: 'L', organizer: { email: 'a@b.com' } }) }) });
  assert.equal((await g.createEvent({ title: 'a', date: '2026-01-01' }, 'UTC')).account, 'a@b.com');
});
test('calendarName returns the calendar owner label', async () => {
  const g = createGoogle({ clientId: 'c', store: memStore(tok(Date.now() + 3600e3)), fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ summary: 'me@x.org', items: [] }) }) });
  assert.equal(await g.calendarName(), 'me@x.org');
});

test('deleteEvent sends DELETE and accepts an empty 204 reply', async () => {
  let seen;
  const g = createGoogle({ clientId: 'c', store: memStore(tok(Date.now() + 3600e3)), fetchImpl: async (u, i) => { seen = { u, i }; return { ok: true, status: 204, json: async () => { throw new Error('no body'); } }; } });
  await g.deleteEvent('abc123');
  assert.equal(seen.i.method, 'DELETE');
  assert.ok(seen.u.endsWith('/events/abc123'));
});
test('deleteEvent treats already-gone (404/410) as done', async () => {
  for (const status of [404, 410]) {
    const g = createGoogle({ clientId: 'c', store: memStore(tok(Date.now() + 3600e3)), fetchImpl: async () => ({ ok: false, status, json: async () => ({ error: { message: 'gone' } }) }) });
    await g.deleteEvent('x');
  }
});
test('deleteEvent signed out -> NOT_SIGNED_IN', async () => {
  await assert.rejects(() => createGoogle({ clientId: 'c', store: memStore() }).deleteEvent('x'), { code: 'NOT_SIGNED_IN' });
});
test('deleteEvent encodes the id', async () => {
  let url;
  const g = createGoogle({ clientId: 'c', store: memStore(tok(Date.now() + 3600e3)), fetchImpl: async (u) => { url = u; return { ok: true, status: 204, json: async () => ({}) }; } });
  await g.deleteEvent('a/b?c');
  assert.ok(url.endsWith('/events/a%2Fb%3Fc'));
});
