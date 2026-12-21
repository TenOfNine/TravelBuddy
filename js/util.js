// Kleine Helfer, die überall gebraucht werden.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// Nur sichere Link-Ziele aus importierten Configs zulassen.
export function safeUrl(u) {
  const s = String(u ?? '').trim();
  return /^(https:\/\/|tel:\+?[0-9 ]+$|mailto:)/i.test(s) ? s : '';
}

export const mapsUrl = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* egal */ } }
};

export const fmt = (date, tz, opts) => new Intl.DateTimeFormat('de-DE', { timeZone: tz, ...opts }).format(date);

// Zeiten in der Config tragen ihren UTC-Offset (z. B. 2030-01-15T08:30:00+01:00).
// Angezeigt wird immer die Ortszeit, die im String steht – unabhängig von der Zeitzone des Handys.
const WALL = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/;
export function wall(iso) {
  const m = WALL.exec(String(iso || ''));
  if (!m) return null;
  const [, y, mo, d, h, mi] = m;
  const day = new Date(Date.UTC(+y, +mo - 1, +d, 12));
  return {
    date: `${y}-${mo}-${d}`,
    time: h != null ? `${h}:${mi}` : '',
    short: fmt(day, 'UTC', { weekday: 'short', day: '2-digit', month: '2-digit' }),
    long: fmt(day, 'UTC', { weekday: 'long', day: '2-digit', month: 'long' }),
    dm: fmt(day, 'UTC', { day: '2-digit', month: '2-digit' })
  };
}

export function duration(ms) {
  const m = Math.round(Math.abs(ms) / 60000);
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} Std.${r ? ` ${r} Min.` : ''}` : `${r} Min.`;
}

export function ago(ts) {
  if (!ts) return 'noch nie';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'gerade eben';
  if (m < 60) return `vor ${m} Min.`;
  const h = Math.round(m / 60);
  if (h < 48) return `vor ${h} Std.`;
  return `am ${fmt(new Date(ts), undefined, { day: '2-digit', month: '2-digit' })}`;
}

// Offset einer Zeitzone in Minuten zu einem Zeitpunkt
export function tzOffset(tz, date = new Date()) {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(date);
    const m = /GMT([+-]\d{1,2})(?::(\d{2}))?/.exec(p.find((x) => x.type === 'timeZoneName')?.value || '');
    if (!m) return 0;
    const h = +m[1];
    return h * 60 + Math.sign(h || 1) * (+m[2] || 0);
  } catch { return 0; }
}

export function validTz(tz) {
  try { new Intl.DateTimeFormat('de-DE', { timeZone: tz }); return true; } catch { return false; }
}

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function slug(s) {
  return String(s || 'reise').toLowerCase()
    .replace(/[äÄ]/g, 'ae').replace(/[öÖ]/g, 'oe').replace(/[üÜ]/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'reise';
}
