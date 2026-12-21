// Live-Daten: Wetter (Open-Meteo) und Kp-Index (NOAA SWPC). Ohne API-Key, Abruf direkt vom Gerät.
import { store, fmt } from './util.js';

const K_WEATHER = (id) => `tb.cache.${id}.weather`;
const K_KPNOW = 'tb.cache.kpNow';
const K_KPFC = 'tb.cache.kpForecast';

export const cache = {
  weather: (id) => store.get(K_WEATHER(id)),
  kpNow: () => store.get(K_KPNOW),
  kpForecast: () => store.get(K_KPFC),
  drop: (id) => store.del(K_WEATHER(id))
};

async function getJSON(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally { clearTimeout(timer); }
}

// NOAA liefert je nach Produkt Arrays mit Kopfzeile oder Objekte – beides wird unterstützt.
function rows(data) {
  if (!Array.isArray(data) || !data.length) return [];
  if (Array.isArray(data[0])) {
    const head = data[0].map((h) => String(h).toLowerCase());
    return data.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  }
  return data.map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v])));
}
const utc = (s) => new Date(String(s).replace(' ', 'T').replace(/Z?$/, 'Z'));

/** Lädt, was die aktive Reise braucht. Gibt {ok, total} zurück. */
export async function refresh(cfg) {
  if (!cfg?.location) return { ok: 0, total: 0 };
  const f = cfg.features;
  const jobs = [];
  const now = Date.now();
  if (f.weather || f.aurora) {
    const { lat, lon } = cfg.location;
    const p = new URLSearchParams({
      latitude: lat, longitude: lon, timezone: cfg.trip.tz, forecast_days: 7,
      current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,cloud_cover',
      hourly: 'cloud_cover,snow_depth',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min'
    });
    jobs.push(getJSON(`https://api.open-meteo.com/v1/forecast?${p}`).then((d) => store.set(K_WEATHER(cfg.trip.id), { at: now, data: d })));
  }
  if (f.aurora) {
    jobs.push(getJSON('https://services.swpc.noaa.gov/json/planetary_k_index_1m.json').then((d) => {
      const r = rows(d); const last = r[r.length - 1];
      if (last) store.set(K_KPNOW, { at: now, kp: Number(last.estimated_kp ?? last.kp_index ?? last.kp) });
    }));
    jobs.push(getJSON('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').then((d) => {
      const list = rows(d).map((x) => ({ t: utc(x.time_tag).toISOString(), kp: Number(x.kp) })).filter((x) => !isNaN(x.kp));
      store.set(K_KPFC, { at: now, list });
    }));
  }
  const res = await Promise.allSettled(jobs);
  return { ok: res.filter((r) => r.status === 'fulfilled').length, total: jobs.length };
}

/* ---------- Auswertung ---------- */
export function wcode(c) {
  if (c === 0) return 'Klar';
  if (c === 1) return 'Überwiegend klar';
  if (c === 2) return 'Teilweise bewölkt';
  if (c === 3) return 'Bedeckt';
  if (c === 45 || c === 48) return 'Nebel';
  if (c >= 51 && c <= 57) return 'Nieselregen';
  if (c >= 61 && c <= 67) return 'Regen';
  if (c === 71) return 'Leichter Schneefall';
  if (c === 73) return 'Schneefall';
  if (c === 75) return 'Starker Schneefall';
  if (c === 77) return 'Schneegriesel';
  if (c >= 80 && c <= 82) return 'Regenschauer';
  if (c === 85 || c === 86) return 'Schneeschauer';
  if (c >= 95) return 'Gewitter';
  return '–';
}

const ymd = (date, tz) => fmt(date, tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('.').reverse().join('-');

/** Stündliche Bewölkung der laufenden bzw. kommenden Nacht (18–4 Uhr Ortszeit). */
export function tonight(w, tz) {
  if (!w?.hourly?.time) return [];
  const now = new Date();
  const hour = Number(fmt(now, tz, { hour: '2-digit', hourCycle: 'h23' }));
  const base = new Date(now.getTime() - (hour < 4 ? 864e5 : 0));
  const from = `${ymd(base, tz)}T18:00`, to = `${ymd(new Date(base.getTime() + 864e5), tz)}T04:00`;
  return w.hourly.time.map((t, i) => ({ t, cc: w.hourly.cloud_cover[i] })).filter((x) => x.t >= from && x.t < to);
}

export function auroraVerdict(kp, cloud, lat) {
  if (kp == null || isNaN(kp)) return { text: 'Keine Kp-Daten', color: 'var(--muted)' };
  const a = Math.abs(lat ?? 67);
  // Grobe Schwelle je nach Breite: im Norden unter dem Polarlichtoval reicht wenig Aktivität
  const need = a >= 66 ? 1.5 : a >= 63 ? 3 : a >= 58 ? 5 : 7;
  const act = kp >= need + 2 ? 2 : kp >= need ? 1 : kp >= need - 1 ? 0.5 : 0.15;
  const sky = cloud == null ? 0.6 : cloud < 30 ? 1 : cloud < 70 ? 0.5 : 0.1;
  const s = act * sky;
  if (s >= 1.5) return { text: 'Sehr gut', color: 'var(--green)' };
  if (s >= 0.8) return { text: 'Gut', color: 'var(--green)' };
  if (s >= 0.35) return { text: 'Möglich', color: 'var(--warn)' };
  return { text: 'Eher gering', color: 'var(--muted)' };
}

export function kpHint(lat) {
  const a = Math.abs(lat ?? 0);
  if (a >= 66) return 'Bei dieser Breite reicht oft schon Kp 1–2';
  if (a >= 63) return 'Bei dieser Breite meist ab Kp 3';
  if (a >= 58) return 'Bei dieser Breite meist ab Kp 5';
  return 'Bei dieser Breite nur bei starken Stürmen (Kp 7+)';
}
