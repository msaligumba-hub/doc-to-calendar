require('dotenv').config();
const path = require('path');
const express = require('express');
const { extractEvents } = require('./lib/extract');
const { toIcs } = require('./lib/ics');

const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const isEvent = (e) => e && typeof e.title === 'string' && e.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') &&
  [e.startTime, e.endTime].every((t) => t == null || t === '' || /^\d{2}:\d{2}$/.test(t));
const norm = (e) => ({ title: e.title.trim(), date: e.date, startTime: e.startTime || null, endTime: e.endTime || null, location: e.location || '', notes: e.notes || '', yearAssumed: !!e.yearAssumed });

function createApp({ anthropic, google }) {
  const app = express();
  app.use(express.json({ limit: '8mb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  const fail = (res, e) => {
    if (e.code === 'NOT_SIGNED_IN') return res.status(401).json({ error: 'NOT_SIGNED_IN' });
    console.error(e);
    res.status(500).json({ error: e.message || 'Server error' });
  };

  app.get('/api/status', (req, res) => res.json({ signedIn: google.isSignedIn() }));
  app.get('/auth/google', (req, res) => res.redirect(google.authUrl()));
  app.get('/auth/callback', async (req, res) => {
    try { await google.handleCallback(String(req.query.code || '')); res.redirect('/'); } catch (e) { fail(res, e); }
  });

  app.post('/api/extract', async (req, res) => {
    const { text, imageBase64, mediaType, timeZone } = req.body || {};
    if (!text?.trim() && !imageBase64) return res.status(400).json({ error: 'Provide text or an image' });
    if (imageBase64 && !MEDIA.includes(mediaType)) return res.status(400).json({ error: 'Image must be JPEG, PNG, WebP or GIF' });
    try {
      const events = await extractEvents({ client: anthropic, text: text?.trim(), imageBase64, mediaType, today: new Date().toLocaleDateString('en-CA', { timeZone: timeZone || 'UTC' }), timeZone: timeZone || 'UTC' });
      res.json({ events });
    } catch (e) { fail(res, e); }
  });

  app.post('/api/events', async (req, res) => {
    const { event, timeZone } = req.body || {};
    if (!isEvent(event)) return res.status(400).json({ error: 'Event needs a title and a YYYY-MM-DD date' });
    try { res.json(await google.createEvent(norm(event), timeZone || 'UTC')); } catch (e) { fail(res, e); }
  });

  app.get('/api/calendar', async (req, res) => {
    const year = Number(req.query.year), month = Number(req.query.month);
    if (!(year > 1999 && month >= 1 && month <= 12)) return res.status(400).json({ error: 'Bad year/month' });
    try { res.json({ events: await google.listEvents(year, month, String(req.query.timeZone || 'UTC')) }); } catch (e) { fail(res, e); }
  });

  app.post('/api/ics', (req, res) => {
    const events = (req.body?.events || []).filter(isEvent).map(norm);
    if (!events.length) return res.status(400).json({ error: 'No valid events' });
    res.type('text/calendar').set('Content-Disposition', 'attachment; filename="events.ics"').send(toIcs(events));
  });

  return app;
}

if (require.main === module) {
  const Anthropic = require('@anthropic-ai/sdk');
  if (!process.env.ANTHROPIC_API_KEY) console.warn('Warning: ANTHROPIC_API_KEY is not set (see .env.example)');
  const port = process.env.PORT || 3000;
  createApp({ anthropic: new Anthropic(), google: require('./lib/google') })
    .listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
}

module.exports = { createApp };
