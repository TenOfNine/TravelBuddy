// Config-Schema v1: prüfen, mit Standardwerten auffüllen und abgeleitete Daten (Zeitstrahl, Zeitraum) bilden.
import { wall, duration, slug, validTz } from './util.js';

export const SCHEMA = 1;

export const FEATURES = [
  ['timeline', 'Zeitstrahl'],
  ['map', 'Karte (Übersicht & Zeitstrahl)'],
  ['flights', 'Flüge'],
  ['cars', 'Mietwagen'],
  ['stays', 'Unterkünfte'],
  ['places', 'Karten-Shortcuts'],
  ['infos', 'Gut zu wissen'],
  ['weather', 'Wetter'],
  ['aurora', 'Aurora-Tracker'],
  ['sun', 'Sonnenauf- und -untergang'],
  ['packing', 'Packliste'],
  ['notes', 'Notizen']
];

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : undefined);
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (v == null ? '' : String(v));
const isIso = (v) => !v || /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z))?$/.test(v);

/** Prüft eine importierte Config und gibt eine bereinigte Kopie zurück. Wirft bei Fehlern. */
export function normalize(input) {
  if (!input || typeof input !== 'object') throw new Error('Die Config ist kein JSON-Objekt.');
  if (input.schema !== SCHEMA) throw new Error(`Unbekannte Config-Version (${input.schema ?? 'fehlt'}). Erwartet: ${SCHEMA}.`);
  const c = structuredClone(input);
  const t = c.trip = c.trip || {};
  if (!str(t.title).trim()) throw new Error('trip.title fehlt.');
  t.id = slug(t.id || t.title);
  t.tz = t.tz || 'Europe/Berlin';
  t.homeTz = t.homeTz || 'Europe/Berlin';
  for (const k of ['tz', 'homeTz']) if (!validTz(t[k])) throw new Error(`Unbekannte Zeitzone in trip.${k}: ${t[k]}`);

  if (c.location) {
    const { lat, lon } = c.location;
    if (typeof lat !== 'number' || typeof lon !== 'number' || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      throw new Error('location.lat/lon müssen Zahlen sein (Breite −90…90, Länge −180…180).');
    }
  }

  const f = c.features = c.features || {};
  for (const [k] of FEATURES) f[k] = f[k] !== false;

  for (const k of ['flights', 'cars', 'stays', 'places', 'events', 'infos', 'packing']) c[k] = arr(c[k]);
  c.notes = str(c.notes);
  c.flights.forEach((fl) => { fl.legs = arr(fl.legs); fl.pax = arr(fl.pax); });
  c.packing = c.packing.filter((p) => p && str(p.text).trim()).map((p) => ({ text: str(p.text).trim(), done: !!p.done }));

  // Zeitangaben prüfen
  const times = [];
  c.flights.forEach((fl) => fl.legs.forEach((l) => times.push(l.dep, l.arr)));
  c.cars.forEach((x) => times.push(x.pickup?.t, x.return?.t));
  c.stays.forEach((x) => times.push(x.checkin?.t, x.checkout?.t));
  c.events.forEach((x) => times.push(x.t));
  times.push(t.start, t.end);
  const bad = times.find((x) => !isIso(x));
  if (bad) throw new Error(`Ungültige Zeitangabe: ${bad} (Format: 2030-01-15T08:30:00+01:00)`);
  return c;
}

/** Alle Ereignisse für den Zeitstrahl, aus Flügen, Mietwagen, Unterkünften und eigenen Einträgen. */
export function events(c) {
  const ev = [];
  const add = (e) => { if (e.t) ev.push({ ...e, date: new Date(e.t) }); };

  // geo: Ortshinweis für die Karte (Koordinaten, IATA-Code oder Fallback auf location)
  const pt = (o) => ({ lat: num(o?.lat), lon: num(o?.lon), iata: o?.airport, text: o?.place, name: o?.place || o?.name });
  c.flights.forEach((fl, fi) => {
    fl.legs.forEach((l, i) => {
      const next = fl.legs[i + 1], leg = `${fi}-${i}`;
      add({
        t: l.dep, kind: 'flight', approx: l.depApprox, zone: l.depZone, leg,
        geo: { iata: l.from, lat: num(l.fromLat), lon: num(l.fromLon), name: l.fromName ? `${l.fromName} (${l.from})` : l.from },
        title: `Abflug ${l.fromName || l.from}${l.fromName && l.from ? ` (${l.from})` : ''}`,
        detail: [fl.airline, l.no, i === 0 && fl.booking ? `Buchung ${fl.booking}` : ''].filter(Boolean).join(' · ')
      });
      add({
        t: l.arr, kind: 'flight', approx: l.arrApprox, zone: l.arrZone, leg,
        geo: { iata: l.to, lat: num(l.toLat), lon: num(l.toLon), name: l.toName ? `${l.toName} (${l.to})` : l.to },
        title: `${next ? 'Landung' : 'Ankunft'} ${l.toName || l.to}${l.toName && l.to ? ` (${l.to})` : ''}`,
        detail: next && next.dep && l.arr ? `Umstieg ca. ${duration(new Date(next.dep) - new Date(l.arr))}` : (l.no || '')
      });
    });
  });
  c.cars.forEach((x) => {
    add({ t: x.pickup?.t, kind: 'car', geo: pt(x.pickup), title: 'Mietwagen abholen', detail: [x.provider, x.pickup?.place].filter(Boolean).join(' · ') });
    add({ t: x.return?.t, kind: 'car', geo: pt(x.return?.place || x.return?.lat != null || x.return?.airport ? x.return : x.pickup), title: 'Mietwagen zurückgeben', detail: [x.return?.place, x.fuel].filter(Boolean).join(' · ') });
  });
  c.stays.forEach((x) => {
    const g = { lat: num(x.lat), lon: num(x.lon), fallbackLocation: true, name: x.name };
    add({ t: x.checkin?.t, kind: 'stay', geo: g, title: `Check-in ${x.name || ''}`.trim(), detail: x.checkin?.text || '' });
    add({ t: x.checkout?.t, kind: 'stay', geo: g, noTime: x.checkout?.noTime, title: `Check-out ${x.name || ''}`.trim(), detail: x.checkout?.text || '' });
  });
  c.events.forEach((x) => add({ kind: 'other', ...x, geo: { lat: num(x.lat), lon: num(x.lon), iata: x.airport, name: x.place || '' } }));
  return ev.filter((e) => !isNaN(e.date)).sort((a, b) => a.date - b.date);
}

export function range(c, ev = events(c)) {
  const start = c.trip.start || ev[0]?.t || null;
  const end = c.trip.end || ev[ev.length - 1]?.t || null;
  return { start, end, startDate: start ? new Date(start) : null, endDate: end ? new Date(end) : null };
}

export function nights(c) {
  if (typeof c.trip.nights === 'number') return c.trip.nights;
  const ins = c.stays.map((s) => wall(s.checkin?.t)?.date).filter(Boolean).sort();
  const outs = c.stays.map((s) => wall(s.checkout?.t)?.date).filter(Boolean).sort();
  if (!ins.length || !outs.length) return null;
  return Math.round((Date.parse(outs[outs.length - 1]) - Date.parse(ins[0])) / 864e5);
}

/** Alle Kalendertage der Reise als 'YYYY-MM-DD' (Ortsdatum laut Config-Zeitangaben). */
export function tripDays(c) {
  const r = range(c);
  const a = wall(r.start)?.date, b = wall(r.end)?.date;
  if (!a || !b) return [];
  const out = [];
  for (let t = Date.parse(a); t <= Date.parse(b) && out.length < 60; t += 864e5) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Packliste zusammenführen: vorhandene Einträge bleiben, gewählte neue kommen dazu. */
export const normText = (s) => str(s).trim().toLowerCase().replace(/\s+/g, ' ');
export function newPackItems(existing, incoming) {
  const have = new Set(existing.map((p) => normText(p.text)));
  const seen = new Set();
  return incoming.filter((p) => {
    const k = normText(p.text);
    if (have.has(k) || seen.has(k)) return false;
    seen.add(k); return true;
  });
}

/** Nur Packliste & Notizen: {schema, kind:'personal', tripId, tripTitle, packing, notes} */
export function normalizePersonal(input) {
  if (input?.schema !== SCHEMA || input.kind !== 'personal') throw new Error('Kein Packlisten-/Notizen-Export.');
  return {
    tripId: input.tripId ? slug(input.tripId) : null,
    tripTitle: str(input.tripTitle),
    packing: arr(input.packing).filter((x) => x && str(x.text).trim()).map((x) => ({ text: str(x.text).trim(), done: !!x.done })),
    notes: str(input.notes)
  };
}
