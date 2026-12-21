const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const { toGoogleEvent, addDays } = require('./events');

const TOKEN_FILE = path.join(__dirname, '..', 'data', 'tokens.json');
const SCOPE = 'https://www.googleapis.com/auth/calendar.events';

function client() {
  const c = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `http://localhost:${process.env.PORT || 3000}/auth/callback`
  );
  if (fs.existsSync(TOKEN_FILE)) c.setCredentials(JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')));
  c.on('tokens', (t) => {
    const prev = fs.existsSync(TOKEN_FILE) ? JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')) : {};
    fs.writeFileSync(TOKEN_FILE, JSON.stringify({ ...prev, ...t }));
  });
  return c;
}

const authUrl = () => client().generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: [SCOPE] });
const isSignedIn = () => fs.existsSync(TOKEN_FILE);

async function handleCallback(code) {
  const c = client();
  const { tokens } = await c.getToken(code);
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens));
}

function calendar() {
  if (!isSignedIn()) throw Object.assign(new Error('Not signed in'), { code: 'NOT_SIGNED_IN' });
  return google.calendar({ version: 'v3', auth: client() });
}
const wrap = async (fn) => {
  try { return await fn(); } catch (e) {
    if (e.code === 'NOT_SIGNED_IN') throw e;
    const msg = String(e.message || '') + JSON.stringify(e.response?.data || '');
    if (/invalid_grant/.test(msg) || e.code === 401 || e.status === 401) {
      try { fs.unlinkSync(TOKEN_FILE); } catch {}
      throw Object.assign(new Error('Not signed in'), { code: 'NOT_SIGNED_IN' });
    }
    throw e;
  }
};

const createEvent = (ev, timeZone) => wrap(async () => {
  const r = await calendar().events.insert({ calendarId: 'primary', requestBody: toGoogleEvent(ev, timeZone) });
  return { id: r.data.id, htmlLink: r.data.htmlLink };
});

const listEvents = (year, month, timeZone) => wrap(async () => {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const r = await calendar().events.list({
    calendarId: 'primary', singleEvents: true, orderBy: 'startTime', maxResults: 250, timeZone,
    timeMin: new Date(addDays(first, -1) + 'T00:00:00Z').toISOString(),
    timeMax: new Date(addDays(next, 1) + 'T00:00:00Z').toISOString(),
  });
  return (r.data.items || []).map((e) => {
    const dt = e.start.dateTime;
    // dateTime comes back in the requested timeZone's offset; slice wall-clock parts directly.
    return { id: e.id, title: e.summary || '(no title)', date: dt ? dt.slice(0, 10) : e.start.date, startTime: dt ? dt.slice(11, 16) : null };
  });
});

module.exports = { authUrl, handleCallback, isSignedIn, createEvent, listEvents };
