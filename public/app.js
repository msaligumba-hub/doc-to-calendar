const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const $ = (id) => document.getElementById(id);
let image = null; // {base64, mediaType}
let view = new Date(); view.setDate(1);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (path, opts) => {
  const r = await fetch(path, opts);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error || `Error ${r.status}`), { status: r.status });
  return body;
};
const post = (path, body) => api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function refreshAuth() {
  const { signedIn } = await api('/api/status');
  $('auth').innerHTML = signedIn ? '<span class="ok">Google connected</span>' : '<a class="btn" href="/auth/google">Sign in with Google</a>';
  return signedIn;
}

// ---- photo ----
$('photo').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  image = null; $('preview').innerHTML = '';
  if (!f) return;
  if (!f.type.startsWith('image/')) { $('msg').textContent = 'Please choose an image file.'; $('msg').className = 'err'; return; }
  const bmp = await createImageBitmap(f);
  const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  image = { base64: url.split(',')[1], mediaType: 'image/jpeg' };
  $('preview').innerHTML = `<img alt="Chosen photo" src="${url}">`;
});

// ---- extract ----
$('extract').addEventListener('click', async () => {
  const text = $('text').value.trim();
  const msg = $('msg'); msg.className = '';
  if (!text && !image) { msg.textContent = 'Choose a photo or paste some text first.'; msg.className = 'err'; return; }
  $('extract').disabled = true; msg.textContent = 'Reading…'; $('review').innerHTML = '';
  try {
    const { events } = await post('/api/extract', { text, imageBase64: image?.base64, mediaType: image?.mediaType, timeZone: tz });
    msg.textContent = events.length ? `Found ${events.length} event${events.length > 1 ? 's' : ''}. Check them, then add.` : 'No events found.';
    events.forEach(renderCard);
  } catch (e) { msg.textContent = e.message; msg.className = 'err'; }
  $('extract').disabled = false;
});

function field(name, label, type, value, wide) {
  return `<div class="${wide ? 'wide' : ''}"><label>${label}<input type="${type}" data-f="${name}" value="${esc(value)}"></label></div>`;
}
function renderCard(ev) {
  const el = document.createElement('div');
  el.className = 'card';
  el.innerHTML =
    (ev.yearAssumed ? '<div class="warn">The year was not written; I assumed it. Please check the date.</div>' : '') +
    `<div class="fields">${field('title', 'Title', 'text', ev.title, true)}${field('date', 'Date', 'date', ev.date)}` +
    `${field('startTime', 'Start', 'time', ev.startTime || '')}${field('endTime', 'End', 'time', ev.endTime || '')}` +
    `${field('location', 'Location', 'text', ev.location, true)}${field('notes', 'Notes', 'text', ev.notes, true)}</div>` +
    '<div class="actions"><button data-act="add">Add to Google Calendar</button><button class="secondary" data-act="ics">Download .ics</button><span class="status"></span></div>';
  const read = () => {
    const o = {}; el.querySelectorAll('[data-f]').forEach((i) => { o[i.dataset.f] = i.value; });
    return { ...o, startTime: o.startTime || null, endTime: o.endTime || null, yearAssumed: false };
  };
  const status = el.querySelector('.status');
  el.querySelector('[data-act=add]').addEventListener('click', async (e) => {
    e.target.disabled = true; status.className = 'status'; status.textContent = 'Adding…';
    try {
      const r = await post('/api/events', { event: read(), timeZone: tz });
      status.className = 'status ok'; status.innerHTML = `Added. <a href="${esc(r.htmlLink)}" target="_blank" rel="noopener">Open in Google Calendar</a>`;
      loadMonth();
    } catch (err) {
      e.target.disabled = false; status.className = 'status err';
      if (err.message === 'NOT_SIGNED_IN') { status.innerHTML = 'Not signed in. <a href="/auth/google">Sign in with Google</a>, then try again.'; refreshAuth(); }
      else status.textContent = err.message;
    }
  });
  el.querySelector('[data-act=ics]').addEventListener('click', async () => {
    try {
      const r = await fetch('/api/ics', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ events: [read()] }) });
      if (!r.ok) throw new Error((await r.json()).error);
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'event.ics'; a.click();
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
  try { events = (await api(`/api/calendar?year=${y}&month=${m}&timeZone=${encodeURIComponent(tz)}`)).events; }
  catch (e) { $('calmsg').textContent = e.message === 'NOT_SIGNED_IN' ? 'Sign in with Google to see your calendar.' : e.message; }
  const by = {}; events.forEach((e) => (by[e.date] ||= []).push(e));
  const first = new Date(y, m - 1, 1), start = new Date(y, m - 1, 1 - first.getDay());
  const todayKey = new Date().toLocaleDateString('en-CA');
  let html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i >= 35 && d.getMonth() !== m - 1) break;
    const key = d.toLocaleDateString('en-CA');
    const cls = [d.getMonth() !== m - 1 ? 'out' : '', key === todayKey ? 'today' : ''].join(' ');
    html += `<div class="${cls}"><span class="d">${d.getDate()}</span>` +
      (by[key] || []).map((e) => `<div class="ev" title="${esc(e.title)}">${esc((e.startTime ? e.startTime + ' ' : '') + e.title)}</div>`).join('') + '</div>';
  }
  $('grid').innerHTML = html;
}
$('prev').addEventListener('click', () => { view.setMonth(view.getMonth() - 1); loadMonth(); });
$('next').addEventListener('click', () => { view.setMonth(view.getMonth() + 1); loadMonth(); });

refreshAuth().then(loadMonth);
