import { extractEvents } from './lib/extract.js';
import { toIcs } from './lib/ics.js';
import { createGoogle } from './lib/google.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const $ = (id) => document.getElementById(id);
let image = null; // {base64, mediaType}
let view = new Date(); view.setDate(1);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Public by design: a Google OAuth client ID is not a secret.
const CLIENT_ID = '533608465466-82eolnbvppjsr8kbmd2vbtca47ord8c2.apps.googleusercontent.com';
const setting = (k) => localStorage.getItem(k) || '';
let g = createGoogle({ clientId: CLIENT_ID, store: localStorage });

// ---- theme ----
const COLORS = { Green: '#2f6b4f', Blue: '#2b5fa8', Purple: '#6b4ba1', Rose: '#b23a5a', Amber: '#a8501f', Slate: '#3f4a5a' };
const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const color = COLORS[setting('color')] ? setting('color') : 'Green';
  const mode = ['light', 'dark', 'auto'].includes(setting('mode')) ? setting('mode') : 'auto';
  const resolved = mode === 'auto' ? (dark.matches ? 'dark' : 'light') : mode;
  document.documentElement.style.setProperty('--accent', COLORS[color]);
  document.documentElement.dataset.mode = resolved;
  document.querySelector('meta[name=theme-color]').content = resolved === 'dark' ? '#161513' : '#f7f4ee';
  document.querySelectorAll('.swatch').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === color)));
  document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
}
$('swatches').innerHTML = Object.entries(COLORS).map(([n, c]) => `<button class="swatch" style="--c:${c}" data-color="${n}" aria-label="${n}" aria-pressed="false"></button>`).join('');
$('swatches').addEventListener('click', (e) => { const b = e.target.closest('.swatch'); if (b) { localStorage.setItem('color', b.dataset.color); applyTheme(); } });
$('modes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { localStorage.setItem('mode', b.dataset.mode); applyTheme(); } });
dark.addEventListener('change', applyTheme);
applyTheme();

$('apiKey').value = setting('apiKey');
const showSettings = (on) => { $('settings').hidden = !on; $('gear').setAttribute('aria-expanded', String(on)); };
showSettings(!setting('apiKey'));
$('gear').addEventListener('click', () => showSettings($('settings').hidden));
$('saveSettings').addEventListener('click', () => {
  localStorage.setItem('apiKey', $('apiKey').value.trim());
  g = createGoogle({ clientId: CLIENT_ID, store: localStorage });
  showSettings(false); refreshAuth(); loadMonth();
});
$('clearSettings').addEventListener('click', () => {
  localStorage.removeItem('apiKey'); localStorage.removeItem('g_token'); localStorage.removeItem('g_seen');
  $('apiKey').value = ''; g = createGoogle({ clientId: CLIENT_ID, store: localStorage }); refreshAuth(); loadMonth();
});

async function signIn() {
  try { await g.signIn(); localStorage.setItem('g_seen', '1'); await refreshAuth(); loadMonth(); } catch (e) { $('msg').textContent = e.message; $('msg').className = 'err'; }
}
async function refreshAuth() {
  $('auth').innerHTML = g.isSignedIn() ? '<span class="ok">Calendar connected</span>' : '<button id="signin" class="btn sm primary" aria-label="Sign in with Google">Sign in</button>';
  $('signin')?.addEventListener('click', signIn);
  return g.isSignedIn();
}

$('refresh').addEventListener('click', () => {
  if ($('review').children.length && !confirm('Refresh the app? Events you have not added yet will be lost.')) return;
  location.reload();
});

// ---- photo ----
$('photo').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  image = null; $('preview').innerHTML = ''; $('photoLabel').textContent = 'Take or choose a photo';
  if (!f) return;
  if (!f.type.startsWith('image/')) { $('msg').textContent = 'Choose an image file'; $('msg').className = 'err'; return; }
  const bmp = await createImageBitmap(f);
  const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  image = { base64: url.split(',')[1], mediaType: 'image/jpeg' };
  $('preview').innerHTML = `<img alt="Chosen photo" src="${url}">`;
  $('photoLabel').textContent = 'Choose a different photo';
});

// ---- extract ----
$('extract').addEventListener('click', async () => {
  const text = $('text').value.trim();
  const msg = $('msg'); msg.className = '';
  if (!text && !image) { msg.textContent = 'Choose a photo or paste a message first'; msg.className = 'err'; return; }
  $('extract').disabled = true; msg.textContent = 'Reading'; $('review').innerHTML = '';
  try {
    const events = await extractEvents({ apiKey: setting('apiKey'), text, imageBase64: image?.base64, mediaType: image?.mediaType, today: new Date().toLocaleDateString('en-CA'), timeZone: tz });
    msg.textContent = events.length ? `Found ${events.length} event${events.length > 1 ? 's' : ''}. Check the details, then add` : 'No events found';
    events.forEach(renderCard);
  } catch (e) { msg.textContent = e.message; msg.className = 'err'; }
  $('extract').disabled = false;
});

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function leaf(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  return m ? `<b>${MONTHS[+m[2] - 1]}</b><span>${+m[3]}</span>` : '<b>---</b><span>?</span>';
}
const REM_TIMED = [['', 'Calendar default'], ['none', 'No reminder'], ['0', 'At start time'], ['10', '10 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']];
const REM_ALLDAY = [['', 'Calendar default'], ['none', 'No reminder'], ['900', 'Day before, 9 AM'], ['2340', '2 days before, 9 AM'], ['9540', '1 week before, 9 AM']];
const remOptions = (allDay, cur) => (allDay ? REM_ALLDAY : REM_TIMED).map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('');

function field(name, label, type, value, cls = '') {
  return `<div class="${cls}"><label>${label}<input type="${type}" data-f="${name}" value="${esc(value)}"></label></div>`;
}
function renderCard(ev) {
  const el = document.createElement('article');
  el.className = 'ev-card';
  el.innerHTML =
    (ev.yearAssumed ? '<div class="warn">The year was not written, so I assumed it. Check the date</div>' : '') +
    `<div class="ev-top"><div class="leaf">${leaf(ev.date)}</div><div class="t">${field('title', 'Title', 'text', ev.title)}</div>` +
    '<button class="icon-btn del" data-act="del" aria-label="Remove this event"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m6 6 1 14h10l1-14"/><path d="M10 11v5M14 11v5"/></svg></button></div>' +
    `<div class="fields">${field('date', 'Date', 'date', ev.date, 'wide')}` +
    `${field('startTime', 'Start', 'time', ev.startTime || '')}${field('endTime', 'End', 'time', ev.endTime || '')}` +
    `${field('location', 'Location', 'text', ev.location, 'wide')}${field('notes', 'Notes', 'text', ev.notes, 'wide')}` +
    `<div class="wide"><label>Reminder<select data-f="reminder">${remOptions(!ev.startTime, '')}</select></label></div></div>` +
    '<div class="actions"><button class="btn primary" data-act="add">Add to Google Calendar</button><button class="btn" data-act="ics">Download .ics</button><div class="status" role="status"></div></div>';
  el.querySelector('[data-act=del]').addEventListener('click', () => {
    el.remove();
    const left = $('review').children.length;
    $('msg').className = '';
    $('msg').textContent = left ? `${left} event${left > 1 ? 's' : ''} left to check` : 'All events removed';
  });
  const rem = el.querySelector('[data-f=reminder]');
  el.querySelector('[data-f=startTime]').addEventListener('input', (e) => {
    const was = rem.value; rem.innerHTML = remOptions(!e.target.value, was); // keeps the pick only if it still exists
  });
  el.querySelector('[data-f=date]').addEventListener('input', (e) => { el.querySelector('.leaf').innerHTML = leaf(e.target.value); });
  const read = () => {
    const o = {}; el.querySelectorAll('[data-f]').forEach((i) => { o[i.dataset.f] = i.value; });
    return { ...o, startTime: o.startTime || null, endTime: o.endTime || null, yearAssumed: false, reminder: o.reminder === '' ? undefined : o.reminder === 'none' ? 'none' : Number(o.reminder) };
  };
  const status = el.querySelector('.status');
  el.querySelector('[data-act=add]').addEventListener('click', async (e) => {
    e.target.disabled = true; status.className = 'status'; status.textContent = 'Adding';
    try {
      const r = await g.createEvent(read(), tz);
      status.className = 'status ok'; status.innerHTML = `Added to your calendar. <a href="${esc(r.htmlLink)}" target="_blank" rel="noopener">Open in Google Calendar</a>`;
      loadMonth();
    } catch (err) {
      e.target.disabled = false; status.className = 'status err';
      if (err.code === 'NOT_SIGNED_IN') { status.innerHTML = 'Google sign-in expired. <button class="btn sm" id="resign">Sign in again</button>'; status.querySelector('#resign').addEventListener('click', signIn); refreshAuth(); }
      else status.textContent = err.message;
    }
  });
  el.querySelector('[data-act=ics]').addEventListener('click', async () => {
    try {
      const ev = read();
      if (!ev.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date)) throw new Error('Add a title and a date first');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([toIcs([ev])], { type: 'text/calendar' })); a.download = 'event.ics'; a.click();
    } catch (err) { status.className = 'status err'; status.textContent = err.message; }
  });
  $('review').appendChild(el);
}

// ---- month view ----
async function loadMonth() {
  const y = view.getFullYear(), m = view.getMonth() + 1;
  $('monthTitle').textContent = view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  let events = [];
  $('calmsg').textContent = '';
  try { events = await g.listEvents(y, m, tz); }
  catch (e) { $('calmsg').textContent = e.code === 'NOT_SIGNED_IN' ? 'Sign in with Google to see your calendar' : e.message; }
  const by = {}; events.forEach((e) => (by[e.date] ||= []).push(e));
  const first = new Date(y, m - 1, 1), start = new Date(y, m - 1, 1 - first.getDay());
  const todayKey = new Date().toLocaleDateString('en-CA');
  let html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i >= 35 && d.getMonth() !== m - 1) break;
    const key = d.toLocaleDateString('en-CA');
    const cls = [d.getMonth() !== m - 1 ? 'out' : '', key === todayKey ? 'today' : ''].join(' ');
    const evs = (by[key] || []).slice(0, 3).map((e) => `<i class="ev" title="${esc(e.title)}"><span class="t">${esc((e.startTime ? e.startTime + ' ' : '') + e.title)}</span></i>`).join('');
    html += `<div class="${cls}"><span class="d">${d.getDate()}</span><div class="evs">${evs}</div></div>`;
  }
  $('grid').innerHTML = html;
  const days = Object.keys(by).sort();
  $('agenda').innerHTML = days.length
    ? days.map((k) => by[k].map((e, i) => {
        const dt = new Date(k + 'T00:00');
        return `<div class="ag"><span class="when">${i ? '' : dt.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</span><span class="what">${esc(e.title)}${e.startTime ? `<span class="time">${e.startTime}</span>` : ''}</span></div>`;
      }).join('')).join('')
    : '<p class="empty">Nothing on the calendar this month</p>';
}
$('prev').addEventListener('click', () => { view.setMonth(view.getMonth() - 1); loadMonth(); });
$('next').addEventListener('click', () => { view.setMonth(view.getMonth() + 1); loadMonth(); });

// Token lasts about an hour. When it has lapsed, try to renew quietly; if Google needs a tap, the button stays.
async function renewQuietly() {
  if (g.isSignedIn() || !setting('g_seen')) return;
  try { await g.silentSignIn(); await refreshAuth(); loadMonth(); } catch { /* needs a tap */ }
}
refreshAuth().then(loadMonth).then(renewQuietly);
document.addEventListener('visibilitychange', () => { if (!document.hidden) renewQuietly(); });
