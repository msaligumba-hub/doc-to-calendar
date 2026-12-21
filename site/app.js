import { extractEvents } from './lib/extract.js';
import { toIcs } from './lib/ics.js';
import { createGoogle } from './lib/google.js';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const $ = (id) => document.getElementById(id);
let image = null; // {base64, mediaType}
let view = new Date(); view.setDate(1);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const setting = (k) => localStorage.getItem(k) || '';
let g = createGoogle({ clientId: setting('clientId') });

$('apiKey').value = setting('apiKey');
$('clientId').value = setting('clientId');
const showSettings = (on) => { $('settings').hidden = !on; $('gear').setAttribute('aria-expanded', String(on)); };
showSettings(!setting('apiKey') || !setting('clientId'));
$('gear').addEventListener('click', () => showSettings($('settings').hidden));
$('saveSettings').addEventListener('click', () => {
  localStorage.setItem('apiKey', $('apiKey').value.trim());
  localStorage.setItem('clientId', $('clientId').value.trim());
  g = createGoogle({ clientId: setting('clientId') });
  showSettings(false); refreshAuth(); loadMonth();
});
$('clearSettings').addEventListener('click', () => {
  localStorage.removeItem('apiKey'); localStorage.removeItem('clientId'); sessionStorage.clear();
  $('apiKey').value = ''; $('clientId').value = ''; g = createGoogle({ clientId: '' }); refreshAuth(); loadMonth();
});

async function signIn() {
  try { await g.signIn(); await refreshAuth(); loadMonth(); } catch (e) { $('msg').textContent = e.message; $('msg').className = 'err'; }
}
async function refreshAuth() {
  $('auth').innerHTML = g.isSignedIn() ? '<span class="ok">Calendar connected</span>' : '<button id="signin" class="btn sm primary">Sign in with Google</button>';
  $('signin')?.addEventListener('click', signIn);
  return g.isSignedIn();
}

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
function field(name, label, type, value, cls = '') {
  return `<div class="${cls}"><label>${label}<input type="${type}" data-f="${name}" value="${esc(value)}"></label></div>`;
}
function renderCard(ev) {
  const el = document.createElement('article');
  el.className = 'ev-card';
  el.innerHTML =
    (ev.yearAssumed ? '<div class="warn">The year was not written, so I assumed it. Check the date</div>' : '') +
    `<div class="ev-top"><div class="leaf">${leaf(ev.date)}</div><div class="t">${field('title', 'Title', 'text', ev.title)}</div></div>` +
    `<div class="fields">${field('date', 'Date', 'date', ev.date, 'wide')}` +
    `${field('startTime', 'Start', 'time', ev.startTime || '')}${field('endTime', 'End', 'time', ev.endTime || '')}` +
    `${field('location', 'Location', 'text', ev.location, 'wide')}${field('notes', 'Notes', 'text', ev.notes, 'wide')}</div>` +
    '<div class="actions"><button class="btn primary" data-act="add">Add to Google Calendar</button><button class="btn" data-act="ics">Download .ics</button><div class="status" role="status"></div></div>';
  el.querySelector('[data-f=date]').addEventListener('input', (e) => { el.querySelector('.leaf').innerHTML = leaf(e.target.value); });
  const read = () => {
    const o = {}; el.querySelectorAll('[data-f]').forEach((i) => { o[i.dataset.f] = i.value; });
    return { ...o, startTime: o.startTime || null, endTime: o.endTime || null, yearAssumed: false };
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

refreshAuth().then(loadMonth);
