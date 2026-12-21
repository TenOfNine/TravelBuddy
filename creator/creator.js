// TripCreator: Reise interaktiv anlegen und als TravelBuddy-Config (Code/JSON) ausgeben.
// Alle Eingaben bleiben im Browser (localStorage). Die Content-Security-Policy in index.html
// verhindert zusätzlich jede Verbindung zu fremden Servern.
import { $, $$, esc, store, toast, copyText, tzOffset, validTz, wall } from '../js/util.js';
import { FEATURES, normalize, events } from '../js/model.js';
import { encodeConfig, decodeConfig } from '../js/codec.js';

const K_DRAFT = 'tc.draft';
const SYS_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
const KINDS = [['stay', 'Unterkunft'], ['flight', 'Flughafen'], ['car', 'Auto'], ['shop', 'Einkaufen'], ['fuel', 'Tanken'], ['other', 'Sonstiges']];

let airports = {};
let draft = store.get(K_DRAFT, null) || blank();
const open = new Set(['sec:trip']);   // aufgeklappte Abschnitte/Einträge

function blank() {
  return {
    schema: 1,
    trip: { title: '', tz: SYS_TZ, homeTz: SYS_TZ },
    location: {},
    features: Object.fromEntries(FEATURES.map(([k]) => [k, true])),
    flights: [], cars: [], stays: [], places: [], events: [],
    infos: [['Notruf', '112']], packing: [], notes: ''
  };
}

/* ---------- Pfade ---------- */
const getP = (o, p) => p.reduce((a, k) => (a == null ? a : a[k]), o);
function setP(o, p, v) {
  let a = o;
  p.slice(0, -1).forEach((k, i) => { if (a[k] == null || typeof a[k] !== 'object') a[k] = typeof p[i + 1] === 'number' ? [] : {}; a = a[k]; });
  const last = p[p.length - 1];
  if (v === undefined) delete a[last]; else a[last] = v;
}

/* ---------- Zeiten ---------- */
// Eingabe: Ortszeit + Zone („H“ Heimat, „D“ Ziel oder fester Offset) → ISO mit UTC-Offset
const pad = (n) => String(n).padStart(2, '0');
const fmtOff = (m) => `${m < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(m) / 60))}:${pad(Math.abs(m) % 60)}`;
function offsetFor(tz, local) {
  const guess = Date.parse(`${local}:00Z`);
  if (isNaN(guess)) return 0;
  const o1 = tzOffset(tz, new Date(guess));
  return tzOffset(tz, new Date(guess - o1 * 60000));
}
const zoneTz = (z) => (z === 'H' ? draft.trip.homeTz : z === 'D' ? draft.trip.tz : null);
function toIso(local, zone) {
  if (!local) return undefined;
  const tz = zoneTz(zone);
  const off = tz ? fmtOff(offsetFor(tz, local)) : zone;
  return `${local}:00${off}`;
}
function zoneOf(iso, fallback) {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?([+-]\d{2}:\d{2})$/.exec(iso || '');
  if (!m) return fallback;
  const cand = fallback === 'H' ? ['H', 'D'] : ['D', 'H'];
  return cand.find((z) => fmtOff(offsetFor(zoneTz(z), m[1])) === m[2]) || m[2];
}
const shortZone = (tz, local) => {
  try { return new Intl.DateTimeFormat('de-DE', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(`${local}:00Z`)).find((x) => x.type === 'timeZoneName')?.value || ''; }
  catch { return ''; }
};

/* ---------- Formular-Definition ---------- */
const F = {
  text: (key, label, o = {}) => ({ t: 'text', key, label, ...o }),
  area: (key, label, o = {}) => ({ t: 'area', key, label, ...o }),
  bool: (key, label, o = {}) => ({ t: 'bool', key, label, ...o }),
  sel: (key, label, options, o = {}) => ({ t: 'sel', key, label, options, ...o }),
  iata: (key, label, o = {}) => ({ t: 'iata', key, label, ...o }),
  when: (key, label, o = {}) => ({ t: 'when', key, label, ...o }),
  lines: (key, label, o = {}) => ({ t: 'lines', key, label, ...o }),
  tz: (key, label, o = {}) => ({ t: 'tz', key, label, ...o }),
  coords: (label, o = {}) => ({ t: 'coords', label, ...o }),
  group: (key, label, fields) => ({ t: 'group', key, label, fields }),
  list: (key, label, itemLabel, fields, make, addLabel = 'Hinzufügen') => ({ t: 'list', key, label, itemLabel, fields, make, addLabel })
};

const LEG = [
  F.text('no', 'Flugnummer', { ph: 'XX123' }),
  F.iata('from', 'Von (IATA)', { nameKey: 'fromName' }), F.text('fromName', 'Von (Name)', { ph: 'automatisch' }),
  F.when('dep', 'Abflug (Ortszeit)', { zone: (p) => (p[1] === 0 ? 'H' : 'D'), zoneKey: 'depZone' }), F.bool('depApprox', 'Abflugzeit ungefähr'),
  F.iata('to', 'Nach (IATA)', { nameKey: 'toName' }), F.text('toName', 'Nach (Name)', { ph: 'automatisch' }),
  F.when('arr', 'Ankunft (Ortszeit)', { zone: (p) => (p[1] === 0 ? 'D' : 'H'), zoneKey: 'arrZone' }), F.bool('arrApprox', 'Ankunftszeit ungefähr'),
  F.text('note', 'Notiz', { wide: true, ph: 'z. B. Terminal' })
];
const PAX = [F.text('name', 'Name', { ph: 'Person 1' }), F.text('ticket', 'E-Ticket-Nr.'), F.text('seat', 'Sitzplatz', { ph: 'Beim Check-in' }), F.lines('bags', 'Gepäck (eine Zeile je Posten)')];
const CARPOINT = (z) => [F.when('t', 'Zeit (Ortszeit)', { zone: () => z }), F.text('place', 'Ort', { ph: 'Flughafen Faro (FAO)' }), F.iata('airport', 'Flughafen (IATA, für die Karte)'), F.coords('Koordinaten (optional)')];

const SECTIONS = [
  { id: 'trip', title: 'Reise', fields: [F.group('trip', '', [
    F.text('title', 'Titel *', { wide: true, ph: 'z. B. Algarve' }),
    F.text('subtitle', 'Untertitel', { wide: true, ph: 'leer = automatisch (Ort · Zeitraum)' }),
    F.tz('tz', 'Zeitzone Reiseziel'), F.tz('homeTz', 'Zeitzone Heimat'),
    F.text('id', 'Kennung', { ph: 'leer = aus dem Titel' })
  ])] },
  { id: 'location', title: 'Reiseziel (Wetter, Sonne, Karte)', fields: [F.group('location', '', [
    F.text('name', 'Ortsname', { ph: 'Lagos' }), F.coords('Koordinaten *', { hint: 'In Google Maps lange auf den Ort drücken und die Zahlen kopieren, z. B. 37.10, -8.67' })
  ])] },
  { id: 'features', title: 'Funktionen', fields: [F.group('features', '', FEATURES.map(([k, l]) => F.bool(k, l)))] },
  { id: 'flights', list: F.list('flights', 'Flüge', (x, i) => x.label || `Flug ${i + 1}`, [
    F.text('label', 'Bezeichnung', { ph: 'Hinflug' }), F.text('airline', 'Airline'), F.text('booking', 'Buchungsnummer'), F.text('info', 'Info', { ph: 'Economy' }),
    F.list('legs', 'Teilstrecken', (x, i) => (x.from || x.to ? `${x.from || '?'} → ${x.to || '?'}${x.no ? ` · ${x.no}` : ''}` : `Teilstrecke ${i + 1}`), LEG, () => ({}), 'Teilstrecke'),
    F.list('pax', 'Reisende', (x, i) => x.name || `Person ${i + 1}`, PAX, () => ({}), 'Person')
  ], () => ({ legs: [{}], pax: [] })) },
  { id: 'stays', list: F.list('stays', 'Unterkünfte', (x, i) => x.name || `Unterkunft ${i + 1}`, [
    F.text('name', 'Name'), F.text('booking', 'Buchungsnummer'),
    F.text('address', 'Adresse', { wide: true }), F.text('mapsQuery', 'Suchbegriff für Google Maps', { ph: 'leer = Adresse' }),
    F.coords('Koordinaten (optional, sonst Reiseziel)'),
    F.group('checkin', 'Check-in', [F.when('t', 'Zeit (Ortszeit)', { zone: () => 'D' }), F.text('text', 'Hinweis', { ph: 'ab 15:00' })]),
    F.group('checkout', 'Check-out', [F.when('t', 'Zeit (Ortszeit)', { zone: () => 'D' }), F.text('text', 'Hinweis'), F.bool('noTime', 'Uhrzeit noch offen')]),
    F.list('refs', 'Weitere Nummern', (x) => x.label || 'Nummer', [F.text('label', 'Bezeichnung', { ph: 'Anreise-Nr.' }), F.text('value', 'Wert')], () => ({}), 'Nummer'),
    F.list('links', 'Links', (x) => x.label || 'Link', [F.text('label', 'Bezeichnung', { ph: 'Gästeportal' }), F.text('url', 'Adresse (https://…)')], () => ({}), 'Link'),
    F.text('phone', 'Telefon', { ph: '+49…' }), F.text('whatsapp', 'WhatsApp-Link', { ph: 'https://wa.me/…' }), F.area('note', 'Notiz', { wide: true })
  ], () => ({})) },
  { id: 'cars', list: F.list('cars', 'Mietwagen', (x, i) => x.provider || `Mietwagen ${i + 1}`, [
    F.text('provider', 'Vermieter'), F.text('broker', 'Vermittler'), F.text('booking', 'Buchungsnummer'), F.text('vehicle', 'Fahrzeug'),
    F.text('features', 'Ausstattung'), F.text('extras', 'Extras'), F.text('km', 'Kilometer'), F.text('fuel', 'Tankregelung'),
    F.group('pickup', 'Abholung', CARPOINT('D')), F.group('return', 'Rückgabe', CARPOINT('D')),
    F.text('phone', 'Telefon'), F.text('hours', 'Öffnungszeiten'), F.lines('insurance', 'Versicherung (eine Zeile je Punkt)'), F.text('deposit', 'Kaution'), F.area('note', 'Notiz', { wide: true })
  ], () => ({})) },
  { id: 'places', list: F.list('places', 'Karten-Shortcuts', (x, i) => x.name || x.label || `Ort ${i + 1}`, [
    F.text('label', 'Bezeichnung', { ph: 'Einkaufen' }), F.text('name', 'Name'), F.text('q', 'Suchbegriff/Adresse für Google Maps', { wide: true }),
    F.sel('kind', 'Art', KINDS), F.text('note', 'Notiz'), F.coords('Koordinaten (optional, für die Karte)')
  ], () => ({ kind: 'other' })) },
  { id: 'events', list: F.list('events', 'Eigene Termine', (x, i) => x.title || `Termin ${i + 1}`, [
    F.text('title', 'Titel'), F.when('t', 'Zeit (Ortszeit)', { zone: () => 'D', zoneKey: 'zone' }), F.text('detail', 'Details', { wide: true }),
    F.sel('kind', 'Art', KINDS), F.iata('airport', 'Flughafen (IATA, optional)'), F.coords('Koordinaten (optional)'),
    F.bool('approx', 'Zeit ungefähr'), F.bool('noTime', 'Uhrzeit offen')
  ], () => ({ kind: 'other' })) },
  { id: 'infos', list: F.list('infos', 'Gut zu wissen', (x) => x[0] || 'Eintrag', [F.text(0, 'Bezeichnung', { ph: 'Notruf' }), F.text(1, 'Wert', { ph: '112' })], () => ['', '']) },
  { id: 'packing', title: 'Packliste & Notizen', fields: [{ t: 'pack', label: 'Packliste (eine Zeile je Eintrag)' }, F.area('notes', 'Notizen', { wide: true })] }
];

/* ---------- Rendern ---------- */
const attrP = (p) => `data-p="${esc(JSON.stringify(p))}"`;
const lbl = (f, inner, cls = '') => `<label class="fld${f.wide ? ' wide' : ''}${cls ? ' ' + cls : ''}"><span>${esc(f.label)}</span>${inner}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</label>`;

function airportHint(code) {
  if (!code) return '';
  const a = airports[String(code).toUpperCase()];
  return a ? `<span class="hint ok">✓ ${esc(a[2])}</span>` : `<span class="hint bad">Unbekannter Code – erscheint nicht auf der Karte</span>`;
}

function field(f, base) {
  const p = [...base, f.key];
  const v = getP(draft, p);
  switch (f.t) {
    case 'text': return lbl(f, `<input type="text" ${attrP(p)} data-t="text" value="${esc(v ?? '')}" placeholder="${esc(f.ph || '')}" autocomplete="off">`);
    case 'area': return lbl(f, `<textarea ${attrP(p)} data-t="text" placeholder="${esc(f.ph || '')}">${esc(v ?? '')}</textarea>`);
    case 'bool': return `<label class="fld chk"><input type="checkbox" ${attrP(p)} data-t="bool" ${v ? 'checked' : ''}><span>${esc(f.label)}</span></label>`;
    case 'sel': return lbl(f, `<select ${attrP(p)} data-t="text">${f.options.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`);
    case 'tz': return lbl(f, `<input type="text" list="tzlist" ${attrP(p)} data-t="tz" value="${esc(v ?? '')}" autocapitalize="off" spellcheck="false"><span class="hint ${validTz(v) ? 'ok' : 'bad'}" data-hint>${validTz(v) ? '✓' : 'Unbekannte Zeitzone'}</span>`);
    case 'iata': return lbl(f, `<input type="text" ${attrP(p)} data-t="iata" data-name="${esc(f.nameKey || '')}" value="${esc(v ?? '')}" maxlength="3" autocapitalize="characters" spellcheck="false" placeholder="z. B. STR"><span data-hint>${airportHint(v)}</span>`);
    case 'lines': return lbl({ ...f, wide: true }, `<textarea ${attrP(p)} data-t="lines">${esc((v || []).join('\n'))}</textarea>`);
    case 'coords': {
      const o = getP(draft, base) || {};
      const val = typeof o.lat === 'number' ? `${o.lat}, ${o.lon}` : '';
      return lbl(f, `<input type="text" ${attrP(base)} data-t="coords" value="${esc(val)}" inputmode="decimal" placeholder="Breite, Länge">`);
    }
    case 'when': {
      const def = f.zone ? f.zone(base) : 'D';
      const z = zoneOf(v, def), local = v ? String(v).slice(0, 16) : '';
      const city = (tz) => String(tz).split('/').pop().replace(/_/g, ' ');
      const opts = [['H', `Heimat – ${city(draft.trip.homeTz)}`]];
      if (draft.trip.tz !== draft.trip.homeTz) opts.push(['D', `Ziel – ${city(draft.trip.tz)}`]); else opts[0][1] = `Ortszeit – ${city(draft.trip.tz)}`;
      if (/^[+-]/.test(z)) opts.push([z, `UTC${z}`]);
      return lbl(f, `<div class="when"><input type="datetime-local" ${attrP(p)} data-t="when" data-part="local" data-zonekey="${esc(f.zoneKey || '')}" value="${esc(local)}">
        <select ${attrP(p)} data-t="when" data-part="zone" data-zonekey="${esc(f.zoneKey || '')}" aria-label="Zeitzone für ${esc(f.label)}">${opts.map(([k, l]) => `<option value="${k}" ${k === z || (k === 'H' && z === 'D' && opts.length === 1) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`);
    }
    case 'pack': return lbl({ ...f, wide: true }, `<textarea data-t="pack" ${attrP(['packing'])}>${esc((draft.packing || []).map((x) => x.text).join('\n'))}</textarea>`);
    case 'group': {
      const inner = f.fields.map((g) => field(g, p)).join('');
      return f.label ? `<div class="sub wide fld"><h3>${esc(f.label)}</h3><div class="fgrid">${inner}</div></div>` : `<div class="fgrid">${inner}</div>`;
    }
    case 'list': return listHtml(f, base);
  }
  return '';
}

function listHtml(f, base) {
  const p = [...base, f.key];
  const items = getP(draft, p) || [];
  const nested = base.length > 0;
  const body = items.map((it, i) => {
    const ip = [...p, i], key = JSON.stringify(ip);
    const inner = `<div class="fgrid">${f.fields.filter((g) => g.t !== 'list').map((g) => field(g, ip)).join('')}</div>${f.fields.filter((g) => g.t === 'list').map((g) => field(g, ip)).join('')}`;
    return `<details class="item" data-open="${esc(key)}" ${open.has(key) ? 'open' : ''}>
      <summary><span>${esc(f.itemLabel(it, i))}</span><button type="button" class="btn small del" data-del="${esc(key)}" aria-label="${esc(f.itemLabel(it, i))} entfernen">Entfernen</button></summary>
      <div class="itembody">${inner}</div></details>`;
  }).join('');
  const add = `<button type="button" class="btn small" data-add="${esc(JSON.stringify(p))}">+ ${esc(f.addLabel)}</button>`;
  return nested ? `<div class="sub wide fld"><h3>${esc(f.label)}</h3>${body}<div>${add}</div></div>` : `${body}<div>${add}</div>`;
}

function sectionHtml(s) {
  const key = `sec:${s.id}`;
  const title = s.title || s.list.label;
  const cnt = s.list ? (draft[s.list.key] || []).length : null;
  const inner = s.list ? listHtml(s.list, []) : s.fields.map((f) => field(f, [])).join('');
  return `<details class="sec" data-open="${key}" ${open.has(key) ? 'open' : ''}><summary>${esc(title)}${cnt != null ? `<span class="cnt">${cnt}</span>` : ''}</summary><div class="secbody">${inner}</div></details>`;
}

function render() {
  const y = window.scrollY;
  $('#app').innerHTML = `
    <section>
      <h1>Neue Reise anlegen</h1>
      <p class="small muted intro">Fülle aus, was du hast – alles ist optional außer Titel. Am Ende bekommst du einen Code für TravelBuddy.</p>
      <p class="privacy">🔒 Eingaben werden nur in diesem Browser gespeichert und nie übertragen.</p>
    </section>
    <section class="card">
      <h2>Entwurf</h2>
      <div class="btns">
        <button type="button" class="btn" data-act="import">Bestehende Reise laden</button>
        <button type="button" class="btn del" data-act="new">Neu beginnen</button>
      </div>
      <div id="importBox" hidden>
        <textarea id="importText" class="mono" spellcheck="false" placeholder="TB1:… oder JSON einfügen"></textarea>
        <div class="btns"><label class="btn">Datei wählen<input type="file" id="importFile" accept=".json,.txt" hidden></label><button type="button" class="btn primary" data-act="import-do">Laden</button></div>
      </div>
    </section>
    ${SECTIONS.map(sectionHtml).join('')}
    <section class="card" id="result"></section>
    <datalist id="tzlist">${(Intl.supportedValuesOf?.('timeZone') || []).map((z) => `<option value="${z}">`).join('')}</datalist>`;
  window.scrollTo(0, y);
  updateResult();
}

/* ---------- Ergebnis ---------- */
function clean(v) {
  if (Array.isArray(v)) { const a = v.map(clean).filter((x) => x !== undefined); return a.length ? a : undefined; }
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) { const c = clean(x); if (c !== undefined) o[k] = c; }
    return Object.keys(o).length ? o : undefined;
  }
  if (v === '' || v == null || (typeof v === 'number' && !isFinite(v))) return undefined;
  if (typeof v === 'string') return v.trim() || undefined;
  return v;
}

function buildConfig() {
  const d = structuredClone(draft);
  d.infos = (d.infos || []).filter((x) => x?.[0] || x?.[1]);
  d.features = { ...draft.features };   // false-Werte behalten
  const c = clean(d) || {};
  c.schema = 1; c.features = d.features;
  return c;
}

function warnings(c) {
  const w = [];
  (c.flights || []).forEach((fl, i) => (fl.legs || []).forEach((l, j) => {
    const name = `${fl.label || `Flug ${i + 1}`}, Teilstrecke ${j + 1}`;
    for (const k of ['from', 'to']) if (l[k] && !airports[l[k]]) w.push(`${name}: Flughafen „${l[k]}“ unbekannt – erscheint nicht auf der Karte`);
    if (!l.dep || !l.arr) w.push(`${name}: Abflug- oder Ankunftszeit fehlt`);
    else if (new Date(l.arr) <= new Date(l.dep)) w.push(`${name}: Ankunft liegt vor dem Abflug – Zeitzonen prüfen`);
  }));
  const f = c.features || {};
  if ((f.weather || f.aurora || f.sun || f.map) && typeof c.location?.lat !== 'number') w.push('Reiseziel ohne Koordinaten – Wetter, Sonne und Aurora bleiben leer');
  (c.stays || []).forEach((s, i) => { if (!s.checkin?.t) w.push(`${s.name || `Unterkunft ${i + 1}`}: Check-in-Zeit fehlt (erscheint nicht im Zeitstrahl)`); });
  return w;
}

let resultTimer = 0;
function updateResult() {
  clearTimeout(resultTimer);
  resultTimer = setTimeout(() => {
    const el = $('#result'); if (!el) return;
    const c = buildConfig();
    let cfg = null, err = null;
    try { cfg = normalize(c); } catch (e) { err = e.message; }
    const w = cfg ? warnings(c) : [];
    const ev = cfg ? events(cfg) : [];
    el.innerHTML = `<h2>Ergebnis</h2>
      ${err ? `<ul class="errs"><li>${esc(err)}</li></ul>` : `<p class="small" style="margin:6px 0 0;color:var(--green)">✓ Gültig: „${esc(cfg.trip.title)}“, ${ev.length} Termine im Zeitstrahl</p>`}
      ${w.length ? `<ul class="warns">${w.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${ev.length ? `<details><summary class="small muted">Zeitstrahl-Vorschau</summary><ul class="evlist">${ev.map((e) => { const x = wall(e.t); return `<li><span class="t">${esc(x.short)} ${e.noTime ? '–:–' : esc(x.time)}</span><span>${esc(e.title)}</span></li>`; }).join('')}</ul></details>` : ''}
      <div class="btns">
        <button type="button" class="btn primary" data-act="open-tb" ${err ? 'disabled' : ''}>In TravelBuddy öffnen</button>
        <button type="button" class="btn" data-act="copy-code" ${err ? 'disabled' : ''}>Code kopieren</button>
        <button type="button" class="btn" data-act="copy-json" ${err ? 'disabled' : ''}>JSON kopieren</button>
        <button type="button" class="btn" data-act="file" ${err ? 'disabled' : ''}>Datei speichern</button>
      </div>
      <p class="privacy" style="margin:10px 0 0">„In TravelBuddy öffnen“ übergibt die Reise innerhalb dieses Browsers an die App. Auf einem anderen Gerät: Code kopieren und dort importieren.</p>`;
  }, 150);
}

async function exportCfg() {
  return normalize(buildConfig());
}

/* ---------- Speichern ---------- */
let saveTimer = 0;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.set(K_DRAFT, draft), 250); }

/* ---------- Ereignisse ---------- */
const pathOf = (el) => JSON.parse(el.dataset.p);
const parseCoords = (s) => {
  const m = /(-?\d+(?:[.,]\d+)?)[\s,;]+(-?\d+(?:[.,]\d+)?)/.exec(String(s));
  if (!m) return null;
  const lat = +m[1].replace(',', '.'), lon = +m[2].replace(',', '.');
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
};

function onInput(e) {
  const el = e.target.closest('[data-p]'); if (!el) return;
  const p = pathOf(el), t = el.dataset.t;
  if (t === 'text') setP(draft, p, el.value === '' ? undefined : el.value);
  else if (t === 'bool') setP(draft, p, el.checked);
  else if (t === 'lines') { const a = el.value.split('\n').map((x) => x.trim()).filter(Boolean); setP(draft, p, a.length ? a : undefined); }
  else if (t === 'pack') {
    const done = new Map((draft.packing || []).map((x) => [x.text, x.done]));
    draft.packing = el.value.split('\n').map((x) => x.trim()).filter(Boolean).map((text) => ({ text, done: !!done.get(text) }));
  } else if (t === 'tz') {
    setP(draft, p, el.value.trim());
    const ok = validTz(el.value.trim()), h = el.parentElement.querySelector('[data-hint]');
    if (h) { h.textContent = ok ? '✓' : 'Unbekannte Zeitzone'; h.className = `hint ${ok ? 'ok' : 'bad'}`; }
  } else if (t === 'iata') {
    el.value = el.value.toUpperCase().replace(/[^A-Z]/g, '');
    setP(draft, p, el.value || undefined);
    el.parentElement.querySelector('[data-hint]').innerHTML = airportHint(el.value);
  } else if (t === 'coords') {
    const c = parseCoords(el.value), o = getP(draft, p) || {};
    if (c) { setP(draft, [...p, 'lat'], c.lat); setP(draft, [...p, 'lon'], c.lon); }
    else if (!el.value.trim()) { delete o.lat; delete o.lon; }
    el.setCustomValidity(c || !el.value.trim() ? '' : 'Format: Breite, Länge – z. B. 37.10, -8.67');
  } else if (t === 'when') {
    const wrap = el.closest('.when');
    const local = wrap.querySelector('[data-part="local"]').value, zone = wrap.querySelector('[data-part="zone"]').value;
    setP(draft, p, toIso(local, zone));
    const zk = el.dataset.zonekey;
    if (zk && local) { const tz = zoneTz(zone); setP(draft, [...p.slice(0, -1), zk], tz ? shortZone(tz, local) : `UTC${zone}`); }
  }
  save(); updateResult();
}

function onChange(e) {
  const el = e.target;
  // Flughafen: Namensfeld automatisch füllen
  if (el.dataset?.t === 'iata' && el.dataset.name) {
    const p = pathOf(el), np = [...p.slice(0, -1), el.dataset.name], a = airports[el.value];
    if (a && !getP(draft, np)) {
      setP(draft, np, a[2]);
      const nameEl = $$('[data-p]').find((x) => x.dataset.p === JSON.stringify(np));
      if (nameEl) nameEl.value = a[2];
      save(); updateResult();
    }
  }
  if (el.dataset?.t === 'tz') render();   // Zonenauswahl der Zeitfelder neu beschriften
  if (el.id === 'importFile' && el.files?.[0]) el.files[0].text().then((t) => { $('#importText').value = t; });
}

async function onClick(e) {
  const add = e.target.closest('[data-add]'), del = e.target.closest('[data-del]'), act = e.target.closest('[data-act]');
  if (add) {
    const p = JSON.parse(add.dataset.add);
    const def = findList(p);
    const list = getP(draft, p) || [];
    const item = def.make();
    list.push(item); setP(draft, p, list);
    // neuen Eintrag samt vorbelegter Untereinträge (z. B. erste Teilstrecke) aufklappen
    const openDeep = (path, v) => {
      open.add(JSON.stringify(path));
      if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) if (Array.isArray(x)) x.forEach((y, i) => openDeep([...path, k, i], y));
    };
    openDeep([...p, list.length - 1], item);
    if (p.length === 1) open.add(`sec:${SECTIONS.find((s) => s.list?.key === p[0])?.id}`);
    save(); render(); return;
  }
  if (del) {
    e.preventDefault();
    const p = JSON.parse(del.dataset.del);
    if (!confirm('Diesen Eintrag entfernen?')) return;
    getP(draft, p.slice(0, -1)).splice(p[p.length - 1], 1);
    save(); render(); return;
  }
  if (!act) return;
  switch (act.dataset.act) {
    case 'new':
      if (!confirm('Den aktuellen Entwurf verwerfen und neu beginnen?')) return;
      draft = blank(); open.clear(); open.add('sec:trip'); save(); render(); window.scrollTo(0, 0); return;
    case 'import': $('#importBox').hidden = !$('#importBox').hidden; return;
    case 'import-do': {
      try {
        const cfg = normalize(await decodeConfig($('#importText').value));
        if (draft.trip?.title && !confirm(`Den aktuellen Entwurf durch „${cfg.trip.title}“ ersetzen?`)) return;
        cfg.infos = (cfg.infos || []).map((x) => [x[0] ?? '', x[1] ?? '']);
        draft = cfg; save(); render(); toast(`„${cfg.trip.title}“ geladen`);
      } catch (err) { toast(`Konnte nicht geladen werden: ${err.message}`); }
      return;
    }
    case 'copy-code': return toast(await copyText(await encodeConfig(await exportCfg())) ? 'Code kopiert' : 'Kopieren nicht möglich');
    case 'copy-json': return toast(await copyText(JSON.stringify(await exportCfg(), null, 2)) ? 'JSON kopiert' : 'Kopieren nicht möglich');
    case 'file': {
      const c = await exportCfg();
      const file = new File([JSON.stringify(c, null, 2)], `${c.trip.id}.travelbuddy.json`, { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return;
    }
    case 'open-tb': {
      store.set('tb.incoming', await encodeConfig(await exportCfg()));
      location.href = '../#import';
      return;
    }
  }
}

function findList(p) {
  // Listendefinition zu einem Pfad suchen (Indizes überspringen)
  let defs = SECTIONS.map((s) => s.list).filter(Boolean), found = null;
  for (const k of p) {
    if (typeof k === 'number') continue;
    found = defs.find((d) => d.key === k);
    defs = (found?.fields || []).filter((f) => f.t === 'list');
  }
  return found;
}

document.addEventListener('input', onInput);
document.addEventListener('change', (e) => { onChange(e); if (e.target.matches('select[data-p], input[type=checkbox][data-p]')) onInput(e); });
document.addEventListener('click', onClick);
document.addEventListener('toggle', (e) => {
  const d = e.target; if (!d.matches?.('details[data-open]')) return;
  if (d.open) open.add(d.dataset.open); else open.delete(d.dataset.open);
}, true);

fetch('../data/airports.json').then((r) => r.json()).then((d) => { airports = d.a || {}; render(); }).catch(() => render());
render();
