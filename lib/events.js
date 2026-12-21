// Pure date math on YYYY-MM-DD / HH:MM strings via UTC Date, so the server's timezone never matters.
const pad = (n) => String(n).padStart(2, '0');

function toUtc(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time || '00:00').split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm));
}
const fmtDate = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
const fmtDateTime = (dt) => `${fmtDate(dt)}T${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:00`;

function addDays(date, n) {
  const dt = toUtc(date);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fmtDate(dt);
}

// Returns {start, end} as Date (UTC-as-local wall clock) for a timed event.
function timedRange(ev) {
  const start = toUtc(ev.date, ev.startTime);
  let end = ev.endTime ? toUtc(ev.date, ev.endTime) : new Date(start.getTime() + 3600000);
  if (end <= start) end = ev.endTime ? new Date(end.getTime() + 86400000) : new Date(start.getTime() + 3600000);
  return { start, end };
}

function toGoogleEvent(ev, timeZone) {
  const out = { summary: ev.title, location: ev.location || undefined, description: ev.notes || undefined };
  if (!ev.startTime) {
    out.start = { date: ev.date };
    out.end = { date: addDays(ev.date, 1) };
  } else {
    const { start, end } = timedRange(ev);
    out.start = { dateTime: fmtDateTime(start), timeZone };
    out.end = { dateTime: fmtDateTime(end), timeZone };
  }
  return out;
}

module.exports = { toGoogleEvent, timedRange, addDays, fmtDateTime };
