// Alle Ansichten als HTML-Strings. Jeder Wert aus der Config läuft durch esc() bzw. safeUrl().
import { esc, safeUrl, mapsUrl, wall, duration, ago, fmt, tzOffset } from './util.js';
import { FEATURES, events, range, nights, tripDays } from './model.js';
import { cache, wcode, tonight, auroraVerdict, kpHint } from './live.js';
import { sunTimes } from './sun.js';

const KIND = { flight: 'var(--k-flight)', car: 'var(--k-car)', stay: 'var(--k-stay)', shop: 'var(--k-shop)', fuel: 'var(--k-car)', other: 'var(--k-other)' };
const KPC = ['#1F3A30', '#24513F', '#2B6B4F', '#5EE6A8', '#5EE6A8', '#A6E36B', '#E8D45A', '#F2A65A', '#F07A5A', '#E0507A'];
const r0 = (n) => (n == null || isNaN(n) ? '–' : Math.round(n));
const copyable = (v) => `<span class="code copy" data-copy="${esc(v)}" role="button" tabindex="0" aria-label="${esc(v)} kopieren">${esc(v)}</span>`;
const ext = (href, label, cls = 'btn') => { const u = safeUrl(href); return u ? `<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener">${esc(label)}</a>` : ''; };
const telBtn = (n) => (n ? `<a class="btn" href="tel:${esc(String(n).replace(/[^+0-9]/g, ''))}">Anrufen</a>` : '');
const mapBtn = (q, label = 'In Google Maps') => (q ? `<a class="btn" href="${esc(mapsUrl(q))}" target="_blank" rel="noopener">${esc(label)}</a>` : '');
const timeLabel = (iso) => wall(iso)?.time || '';
const dateTime = (iso) => { const w = wall(iso); return w ? `${w.short}${w.time ? ` · ${w.time}` : ''}` : ''; };
const kv = (rows) => {
  const r = rows.filter(([, v]) => v != null && v !== '');
  return r.length ? `<dl class="kv">${r.map(([k, v, raw]) => `<dt>${esc(k)}</dt><dd>${raw ? v : esc(v)}</dd>`).join('')}</dl>` : '';
};
const ymdIn = (date, tz) => fmt(date, tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('.').reverse().join('-');
const hm = (d, tz) => (d ? fmt(d, tz, { hour: '2-digit', minute: '2-digit' }) : '–');

/* ===================== Übersicht ===================== */
export function overview(c, st) {
  const ev = events(c), r = range(c), now = new Date();
  const f = c.features;
  let status = '';
  if (r.startDate && now < r.startDate) {
    const d = Math.ceil((r.startDate - now) / 864e5);
    status = tile(d, d === 1 ? 'Tag bis Abflug' : 'Tage bis Abflug');
  } else if (r.startDate && r.endDate && now <= r.endDate) {
    const total = tripDays(c).length || '?';
    status = tile(`Tag ${Math.floor((now - r.startDate) / 864e5) + 1}`, `von ${total}`);
  } else if (r.endDate) status = tile('✓', 'Reise vorbei');
  const n = nights(c);
  const diff = (tzOffset(c.trip.tz, r.startDate || now) - tzOffset(c.trip.homeTz, r.startDate || now)) / 60;
  const tiles = [status, n != null ? tile(n, n === 1 ? 'Nacht' : 'Nächte') : '',
    c.trip.tz !== c.trip.homeTz ? tile(diff === 0 ? '±0 h' : `${diff > 0 ? '+' : ''}${diff} h`, 'Zeitunterschied') : ''].filter(Boolean);

  const subtitle = c.trip.subtitle || [c.location?.name, r.start && r.end ? `${wall(r.start).dm}–${wall(r.end).dm}${wall(r.end).date.slice(0, 4)}` : ''].filter(Boolean).join(' · ');
  const nx = f.timeline ? ev.find((e) => e.date > now) : null;

  // Kacheln Karte / Wetter / Aurora / Sonne
  const mini = [];
  if (f.timeline && f.map) {
    mini.push(`<a class="card mini maptile" href="#zeitstrahl" aria-label="Route und Zeitstrahl öffnen">
      <div class="mappreview" id="ovMap"></div>
      <div class="maptile-txt"><div class="xs muted">Route &amp; Zeitstrahl</div><div class="small"><b>${ev.length} Ereignisse</b></div></div></a>`);
  }
  if (c.location && f.weather) {
    const w = cache.weather(c.trip.id)?.data;
    mini.push(`<a class="card mini" href="#wetter"><div class="xs muted">Wetter ${esc(c.location.name || '')}</div>
      <div class="mid">${w ? r0(w.current?.temperature_2m) + '°' : '–'}</div><div class="xs muted">${w ? esc(wcode(w.current?.weather_code)) : 'noch nicht geladen'}</div></a>`);
  }
  if (c.location && f.aurora) {
    const kp = cache.kpNow()?.kp, tn = tonight(cache.weather(c.trip.id)?.data, c.trip.tz);
    const cloud = tn.length ? tn.reduce((a, b) => a + b.cc, 0) / tn.length : null;
    const v = auroraVerdict(kp, cloud, c.location.lat);
    mini.push(`<a class="card mini aurora" href="#wetter"><div class="xs muted">Aurora heute Nacht</div>
      <div class="mid" style="color:${v.color}">${esc(v.text)}</div><div class="xs muted">Kp ${kp == null ? '–' : kp.toFixed(1)} · Wolken ${cloud == null ? '–' : Math.round(cloud) + ' %'}</div></a>`);
  }
  if (c.location && f.sun) {
    const s = sunTimes(ymdIn(now, c.trip.tz), c.location.lat, c.location.lon);
    mini.push(`<a class="card mini" href="#wetter"><div class="xs muted">Sonne heute (${esc(c.location.name || 'Ziel')})</div>
      <div class="mid">${sunLine(s, c.trip.tz)}</div><div class="xs muted">${s.polar ? '' : 'Tageslicht ' + esc(duration(s.dayMs))}</div></a>`);
  }

  const summary = [];
  if (f.flights) c.flights.forEach((fl) => {
    const a = fl.legs[0], b = fl.legs[fl.legs.length - 1];
    if (a && b) summary.push([fl.label || 'Flug', `${wall(a.dep)?.dm || ''} · ${timeLabel(a.dep)} ${a.from || ''} → ${timeLabel(b.arr)} ${b.to || ''}`]);
  });
  if (f.cars) c.cars.forEach((x) => summary.push(['Mietwagen', [x.provider, x.pickup?.t ? timeLabel(x.pickup.t) : ''].filter(Boolean).join(' · ')]));
  if (f.stays) c.stays.forEach((x) => summary.push(['Unterkunft', x.name || '']));

  return `
  <section><h1>${esc(c.trip.title)}</h1>${subtitle ? `<p class="muted" style="margin:4px 0 0">${esc(subtitle)}</p>` : ''}</section>
  ${tiles.length ? `<div class="tiles">${tiles.join('')}</div>` : ''}
  ${nx ? `<section class="card accent">
    <div class="label">Als Nächstes</div>
    <h2 style="margin-top:4px">${esc(nx.title)}</h2>
    <div class="small" style="color:var(--accent-sub)">${esc(wall(nx.t).short)} · ${nx.noTime ? 'Uhrzeit offen' : (nx.approx ? 'ca. ' : '') + esc(timeLabel(nx.t)) + ' Uhr'}${nx.detail ? ' · ' + esc(nx.detail) : ''}</div>
  </section>` : ''}
  ${mini.length ? `<div class="tiles wide2">${mini.join('')}</div>` : ''}
  ${f.places && c.places.length ? placesCard(c) : ''}
  ${summary.length ? `<section class="card"><h2>Kurzüberblick</h2>${kv(summary)}</section>` : ''}`;
}
const tile = (big, small) => `<div class="card tile"><div class="mid">${esc(big)}</div><div class="xs muted">${esc(small)}</div></div>`;

function placesCard(c) {
  return `<section class="card"><h2>Karten</h2><div class="places">${c.places.map((p) => `
    <a class="place" href="${esc(mapsUrl(p.q || p.name))}" target="_blank" rel="noopener">
      <span class="dot" style="background:${KIND[p.kind] || KIND.other}"></span>
      <span class="pl"><span class="xs muted">${esc(p.label || '')}</span><b>${esc(p.name || p.q)}</b>${p.note ? `<span class="xs muted">${esc(p.note)}</span>` : ''}</span>
      <span class="go" aria-hidden="true">↗</span>
    </a>`).join('')}</div></section>`;
}

/* ===================== Zeitstrahl ===================== */
export function timeline(c) {
  const ev = events(c), now = new Date();
  if (!ev.length) return `<h1>Zeitstrahl</h1><section class="card"><p class="muted">Keine Ereignisse in der Config.</p></section>`;
  const nx = ev.find((e) => e.date > now);
  let lastDay = '';
  const items = ev.map((e, idx) => {
    const w = wall(e.t);
    const head = w.long !== lastDay ? `<div class="day">${esc(w.long)}</div>` : '';
    lastDay = w.long;
    const cls = e.date < now ? 'past' : e === nx ? 'next' : '';
    const col = KIND[e.kind] || KIND.other;
    const when = e.noTime ? 'Uhrzeit offen' : `${e.approx ? 'ca. ' : ''}${w.time} Uhr${e.zone ? ` (${e.zone})` : ''}`;
    return `${head}<li class="${cls}" data-ev="${idx}" tabindex="0">
      <div class="rail"><span class="dot" style="background:${col};box-shadow:0 0 0 3px var(--card),0 0 0 4px ${col}"></span><span class="bar"></span></div>
      <div class="body"><div class="xs muted">${esc(when)}</div><div class="title">${esc(e.title)}</div>${e.detail ? `<div class="small muted">${esc(e.detail)}</div>` : ''}</div></li>`;
  }).join('');
  const map = c.features.map ? `<div class="mapwrap" id="tlMap" aria-label="Karte aller Orte der Reise"><div class="mapload">Karte wird geladen …</div></div>` : '';
  return `${map}<h1${map ? ' class="sr-only"' : ''}>Zeitstrahl</h1>
  <section class="card">
    <div class="row"><span class="xs muted">${ev.length} Ereignisse · Ortszeiten</span>
      <span class="xs legend"><span style="color:${KIND.flight}">● Flug</span><span style="color:${KIND.car}">● Auto</span><span style="color:${KIND.stay}">● Unterkunft</span></span></div>
    <ol class="tl">${items}</ol>
  </section>${map ? '<p class="xs muted tlend">Ende der Reise · Tippe auf einen Eintrag, um ihn auf der Karte zu zeigen</p>' : ''}`;
}

/* ===================== Reise ===================== */
function flightCard(fl) {
  const a = fl.legs[0], b = fl.legs[fl.legs.length - 1];
  if (!a || !b) return '';
  const total = a.dep && b.arr ? duration(new Date(b.arr) - new Date(a.dep)) : '';
  const stops = fl.legs.length - 1;
  const legs = fl.legs.map((l, i) => {
    const next = fl.legs[i + 1];
    const lay = next && l.arr && next.dep ? `<div class="layover">Umstieg ${esc(l.toName || l.to || '')} · ca. ${esc(duration(new Date(next.dep) - new Date(l.arr)))}</div>` : '';
    return `<div class="leg"><div class="row"><b>${esc(l.no || '')}</b><span class="small">${esc(l.from || '')} ${l.depApprox ? 'ca. ' : ''}${esc(timeLabel(l.dep))} → ${esc(l.to || '')} ${l.arrApprox ? 'ca. ' : ''}${esc(timeLabel(l.arr))}</span></div>${l.note ? `<div class="xs muted">${esc(l.note)}</div>` : ''}</div>${lay}`;
  }).join('');
  const pax = fl.pax.map((p) => `
    <div class="inset" style="margin-top:8px">
      <div class="row"><b>${esc(p.name || 'Person')}</b>${p.seat ? `<span class="xs muted">Sitz: ${esc(p.seat)}</span>` : ''}</div>
      ${p.ticket ? `<div class="xs muted" style="margin-top:2px">E-Ticket ${copyable(p.ticket)}</div>` : ''}
      ${p.bags?.length ? `<ul class="dots small muted">${p.bags.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    </div>`).join('');
  return `<div class="inset">
    <div class="row xs muted"><span>${esc(fl.label || 'Flug')} · ${esc(wall(a.dep)?.short || '')}</span><span>${esc(fl.airline || '')}</span></div>
    <div class="route">
      <div><div class="mid">${esc(a.from || '')}</div><div class="xs muted">${esc(timeLabel(a.dep))}${a.fromName ? ' · ' + esc(a.fromName) : ''}</div></div>
      <svg height="16" viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true" fill="none" style="stroke:var(--dash)" stroke-width="1.5"><path d="M2 8h94" stroke-dasharray="3 4"/></svg>
      <div style="text-align:right"><div class="mid">${esc(b.to || '')}</div><div class="xs muted">${esc(timeLabel(b.arr))}${b.toName ? ' · ' + esc(b.toName) : ''}</div></div>
    </div>
    <div class="xs muted" style="margin-top:8px">${[stops ? `${stops} Stopp${stops > 1 ? 's' : ''}` : 'Direkt', total, fl.info].filter(Boolean).map(esc).join(' · ')}</div>
    ${fl.legs.length > 1 ? `<div class="legs">${legs}</div>` : ''}
    ${fl.booking ? `<div class="small" style="margin-top:8px">Buchungsnummer ${copyable(fl.booking)}</div>` : ''}
  </div>
  ${pax ? `<details><summary class="small muted">Reisende &amp; Gepäck</summary>${pax}</details>` : ''}`;
}

function stayCard(s) {
  const refs = (s.refs || []).map((x) => [x.label, copyable(x.value), true]);
  return `<section class="card">
    <h2>Unterkunft</h2>
    <div style="font-weight:600;margin-top:8px">${esc(s.name || '')}</div>
    ${s.address ? `<div class="small muted">${esc(s.address)}</div>` : ''}
    ${kv([['Check-in', dateTime(s.checkin?.t) + (s.checkin?.text ? ` (${s.checkin.text})` : '')],
      ['Check-out', s.checkout?.noTime ? `${wall(s.checkout?.t)?.short || ''} · ${s.checkout?.text || 'Uhrzeit offen'}` : dateTime(s.checkout?.t) + (s.checkout?.text ? ` (${s.checkout.text})` : '')],
      ['Buchung', s.booking ? copyable(s.booking) : '', true], ...refs])}
    ${s.note ? `<p class="xs muted" style="margin:10px 0 0">${esc(s.note)}</p>` : ''}
    <div class="btns">
      ${(s.links || []).map((l, i) => ext(l.url, l.label || 'Link', i === 0 ? 'btn primary' : 'btn')).join('')}
      ${mapBtn(s.mapsQuery || s.address)}
      ${ext(s.whatsapp, 'WhatsApp')}
      ${telBtn(s.phone)}
    </div>
  </section>`;
}

function carCard(x) {
  return `<section class="card">
    <h2>Mietwagen</h2>
    <div style="font-weight:600;margin-top:8px">${esc(x.provider || '')}${x.broker ? ` <span class="small muted">über ${esc(x.broker)}</span>` : ''}</div>
    ${x.vehicle || x.features ? `<div class="small muted">${[x.vehicle, x.features].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
    ${kv([['Abholung', dateTime(x.pickup?.t)], ['Rückgabe', dateTime(x.return?.t)], ['Ort', x.pickup?.place],
      ...(x.return?.place && x.return.place !== x.pickup?.place ? [['Rückgabeort', x.return.place]] : []),
      ['Öffnungszeiten', x.hours], ['Buchung', x.booking ? copyable(x.booking) : '', true], ['Extras', x.extras], ['Kilometer', x.km], ['Tank', x.fuel]])}
    ${x.insurance?.length || x.deposit ? `<details><summary class="small muted">Versicherung &amp; Kaution</summary>
      <ul class="dots small muted">${(x.insurance || []).map((i) => `<li>${esc(i)}</li>`).join('')}${x.deposit ? `<li>${esc(x.deposit)}</li>` : ''}</ul></details>` : ''}
    ${x.note ? `<p class="xs muted" style="margin:8px 0 0">${esc(x.note)}</p>` : ''}
    <div class="btns">${mapBtn(x.pickup?.mapsQuery || x.pickup?.place, 'Abholort in Google Maps')}${telBtn(x.phone)}</div>
  </section>`;
}

export function trip(c, st) {
  const f = c.features, out = ['<h1>Reise</h1>'];
  if (f.flights && c.flights.length) out.push(`<section class="card"><h2 style="margin-bottom:12px">Flüge</h2><div class="stack">${c.flights.map(flightCard).join('')}</div></section>`);
  if (f.stays) c.stays.forEach((s) => out.push(stayCard(s)));
  if (f.cars) c.cars.forEach((x) => out.push(carCard(x)));
  if (f.infos && c.infos.length) out.push(`<section class="card"><h2>Gut zu wissen</h2>${kv(c.infos.map(([k, v]) => [k, v]))}</section>`);
  if (f.packing) out.push(`<section class="card"><h2>Packliste</h2>
    <ul class="plain">${st.packing.map((p, i) => `
      <li class="check"><input type="checkbox" id="pk${i}" data-pack="${i}" ${p.done ? 'checked' : ''}><label for="pk${i}">${esc(p.text)}</label><button type="button" data-action="pack-del" data-i="${i}" aria-label="${esc(p.text)} entfernen">×</button></li>`).join('')}</ul>
    <form class="add" data-form="pack"><input type="text" name="text" placeholder="Eintrag hinzufügen" aria-label="Packlisten-Eintrag"><button class="btn primary" type="submit" aria-label="Hinzufügen">+</button></form>
  </section>`);
  if (f.notes) out.push(`<section class="card"><h2>Notizen</h2><textarea id="notes" aria-label="Notizen" placeholder="Wird nur auf diesem Gerät gespeichert">${esc(st.notes)}</textarea></section>`);
  if (out.length === 1) out.push('<section class="card"><p class="muted">Für diese Reise sind keine Reise-Bereiche aktiviert.</p></section>');
  return out.join('');
}

/* ===================== Wetter, Sonne, Aurora ===================== */
function sunLine(s, tz) {
  if (s.polar === 'day') return 'Mitternachtssonne';
  if (s.polar === 'night') return 'Polarnacht';
  return `${hm(s.rise, tz)} – ${hm(s.set, tz)}`;
}

function sunCard(c) {
  const { lat, lon } = c.location, tz = c.trip.tz;
  const today = ymdIn(new Date(), tz);
  const days = tripDays(c);
  const list = days.includes(today) ? days : [today, ...days];
  const rows = list.map((d) => {
    const s = sunTimes(d, lat, lon);
    const w = wall(d);
    const dark = s.polar === 'night' ? 'ganztags' : s.nautDusk ? hm(s.nautDusk, tz) : 'nicht ganz';
    return `<tr class="${d === today ? 'today' : ''}"><th scope="row">${d === today ? 'Heute' : esc(w.short)}</th>
      <td>${s.polar ? `<span class="xs">${esc(sunLine(s, tz))}</span>` : esc(hm(s.rise, tz))}</td><td>${s.polar ? '' : esc(hm(s.set, tz))}</td>
      <td>${esc(s.polar ? (s.polar === 'day' ? '24 Std.' : '0') : duration(s.dayMs))}</td><td>${esc(dark)}</td></tr>`;
  }).join('');
  return `<section class="card">
    <div class="row"><h2>Sonne</h2><span class="xs muted">${esc(c.location.name || '')} · Ortszeit</span></div>
    <div class="tablewrap"><table class="sun">
      <thead><tr><th scope="col">Tag</th><th scope="col">Auf</th><th scope="col">Unter</th><th scope="col">Tageslicht</th><th scope="col">Dunkel ab</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <p class="xs muted" style="margin:10px 0 0">Lokal berechnet, Genauigkeit ca. ±2 Min. „Dunkel ab“ = Ende der nautischen Dämmerung (Sonne 12° unter dem Horizont).</p>
  </section>`;
}

export function weather(c) {
  const f = c.features, tz = c.trip.tz, out = [`<h1>${esc(weatherTitle(c))}</h1>`];
  if (!c.location) return out.concat('<section class="card"><p class="muted">In der Config fehlt <code>location</code> (Breite/Länge).</p></section>').join('');
  const W = cache.weather(c.trip.id), w = W?.data;

  if (f.weather) {
    let body;
    if (!w) body = '<p class="muted small" style="margin:12px 0 0">Noch keine Wetterdaten. Sobald Internet da ist, wird automatisch geladen.</p>';
    else {
      const cur = w.current || {};
      const i = w.hourly?.time?.indexOf(String(cur.time || '').slice(0, 13) + ':00');
      const sd = i >= 0 ? w.hourly.snow_depth?.[i] : null;
      const days = (w.daily?.time || []).map((t, k) => `<div class="d"><span class="muted">${esc(wall(t).short.split(',')[0])}</span><b>${r0(w.daily.temperature_2m_max[k])}°</b><span class="muted">${r0(w.daily.temperature_2m_min[k])}°</span></div>`).join('');
      body = `<div class="nowrow"><div class="big">${r0(cur.temperature_2m)}°</div>
        <div class="small muted">${esc(wcode(cur.weather_code))}<br>Gefühlt ${r0(cur.apparent_temperature)}° · Wind ${r0(cur.wind_speed_10m)} km/h${sd != null ? `<br>Schneehöhe ${Math.round(sd * 100)} cm` : ''}</div></div>
        <div class="xs muted" style="margin-top:10px">Vorhersage ab heute</div><div class="days">${days}</div>`;
    }
    out.push(`<section class="card"><div class="row"><h2>Wetter ${esc(c.location.name || '')}</h2><span class="xs muted">Stand ${esc(ago(W?.at))}</span></div>${body}</section>`);
  }
  if (f.sun) out.push(sunCard(c));
  if (f.aurora) {
    const K = cache.kpNow(), F = cache.kpForecast();
    const tn = tonight(w, tz);
    const cloud = tn.length ? tn.reduce((a, b) => a + b.cc, 0) / tn.length : null;
    const v = auroraVerdict(K?.kp, cloud, c.location.lat);
    const lit = K?.kp == null ? -1 : Math.floor(K.kp);
    let fc = '';
    if (F?.list?.length) {
      const byDay = {};
      F.list.filter((x) => new Date(x.t) > new Date(Date.now() - 3 * 36e5)).forEach((x) => {
        const k = fmt(new Date(x.t), tz, { weekday: 'short', day: '2-digit', month: '2-digit' });
        byDay[k] = Math.max(byDay[k] ?? 0, x.kp);
      });
      fc = `<div class="fc">${Object.entries(byDay).slice(0, 3).map(([d, kp]) => `
        <div class="inset" style="text-align:center"><div class="xs muted">${esc(d)}</div><div class="mid" style="--kp:${KPC[Math.min(9, Math.floor(kp))]}">${kp.toFixed(1)}</div><div class="xs muted">max. Kp</div></div>`).join('')}</div>`;
    }
    const clouds = tn.length ? `<h3 style="margin-top:16px">Bewölkung heute Nacht</h3>
      <div class="bars" role="img" aria-label="Bewölkung je Stunde von 18 bis 4 Uhr">${tn.map((x) => `<div style="height:${Math.max(4, x.cc)}%;background:${x.cc < 30 ? 'var(--cc-clear)' : x.cc < 70 ? 'var(--cc-some)' : 'var(--cc-over)'}"></div>`).join('')}</div>
      <div class="bars-l">${tn.map((x) => `<span>${esc(x.t.slice(11, 13))}</span>`).join('')}</div>` : '';
    out.push(`<section class="card aurora">
      <div class="row"><h2>Aurora-Tracker</h2><span class="xs muted">Stand ${esc(ago(K?.at))}</span></div>
      <div class="nowrow"><div class="big" style="color:var(--green)">Kp ${K?.kp == null ? '–' : K.kp.toFixed(1)}</div>
        <div class="small" style="color:var(--accent-sub)">Chance heute Nacht: <b style="color:${v.color}">${esc(v.text)}</b><br>Bewölkung 18–4 Uhr: ${cloud == null ? '–' : Math.round(cloud) + ' %'}</div></div>
      <div class="kpscale" role="img" aria-label="Kp-Skala 0 bis 9">${KPC.map((col, i) => `<span class="${i <= lit ? 'lit' : ''}" style="background:${col}"></span>`).join('')}</div>
      <div class="row xs muted" style="margin-top:4px"><span>0</span><span>${esc(kpHint(c.location.lat))}</span><span>9</span></div>
      ${fc}${clouds}
      <p class="xs muted" style="margin:12px 0 0">Kp-Werte: NOAA SWPC · Wetter: Open-Meteo. Die Einschätzung ist ein grober Richtwert aus Kp, Breite und Bewölkung.</p>
    </section>`);
  }
  out.push('<button class="btn primary wide" type="button" data-action="refresh">Jetzt aktualisieren</button>');
  return out.join('');
}

export function weatherTitle(c) {
  const f = c.features;
  const parts = [f.weather && 'Wetter', f.sun && !f.weather && 'Sonne', f.aurora && 'Aurora'].filter(Boolean);
  return parts.join(' & ') || 'Wetter';
}

/* ===================== Einstellungen ===================== */
export function settings(c, all, activeId, theme = 'system', mapFollow = true) {
  const r = c ? range(c) : null;
  const th = (v, t, sub) => `<label class="tripopt"><input type="radio" name="theme" value="${v}" ${theme === v ? 'checked' : ''}><span><b>${t}</b>${sub ? `<span class="xs muted">${sub}</span>` : ''}</span></label>`;
  return `<h1>Einstellungen</h1>
  <section class="card">
    <h2>Reisen</h2>
    ${all.length ? `<div class="stack" style="margin-top:12px" role="radiogroup" aria-label="Aktive Reise">${all.map((t) => {
      const rr = range(t);
      return `<label class="tripopt"><input type="radio" name="activeTrip" value="${esc(t.trip.id)}" ${t.trip.id === activeId ? 'checked' : ''}>
        <span><b>${esc(t.trip.title)}</b><span class="xs muted">${rr.start ? esc(wall(rr.start).dm + '–' + wall(rr.end).dm + wall(rr.end).date.slice(0, 4)) : 'ohne Datum'}</span></span></label>`;
    }).join('')}</div>` : '<p class="muted small">Noch keine Reise gespeichert.</p>'}
    <div class="btns"><a class="btn primary" href="#import">Neue Reise</a>${c ? '<button class="btn danger" type="button" data-action="trip-delete">Aktive Reise löschen</button>' : ''}</div>
  </section>
  ${c ? `
  <section class="card">
    <h2>Funktionen</h2>
    <p class="xs muted" style="margin:4px 0 8px">Gilt für „${esc(c.trip.title)}“</p>
    <div class="toggles">${FEATURES.map(([k, label]) => `
      <label class="toggle"><span>${esc(label)}</span><input type="checkbox" role="switch" data-feature="${k}" ${c.features[k] ? 'checked' : ''}></label>`).join('')}</div>
  </section>

  <section class="card">
    <h2>Grunddaten</h2>
    <form data-form="basics" class="form">
      <label>Titel<input type="text" name="title" value="${esc(c.trip.title)}" required></label>
      <label>Untertitel <span class="xs muted">(leer = automatisch)</span><input type="text" name="subtitle" value="${esc(c.trip.subtitle || '')}"></label>
      <label>Ortsname (Wetter/Sonne)<input type="text" name="locName" value="${esc(c.location?.name || '')}"></label>
      <div class="grid2">
        <label>Breite<input type="text" inputmode="decimal" name="lat" value="${esc(c.location?.lat ?? '')}"></label>
        <label>Länge<input type="text" inputmode="decimal" name="lon" value="${esc(c.location?.lon ?? '')}"></label>
      </div>
      <div class="grid2">
        <label>Zeitzone Ziel<input type="text" name="tz" value="${esc(c.trip.tz)}" autocapitalize="off" spellcheck="false"></label>
        <label>Zeitzone Heimat<input type="text" name="homeTz" value="${esc(c.trip.homeTz)}" autocapitalize="off" spellcheck="false"></label>
      </div>
      <p class="xs muted" style="margin:0">Zeitraum: ${r?.start ? esc(dateTime(r.start) + ' bis ' + dateTime(r.end)) : '–'} (aus den Terminen berechnet, überschreibbar mit <code>trip.start</code>/<code>trip.end</code> im JSON-Editor)</p>
      <button class="btn primary" type="submit">Speichern</button>
    </form>
  </section>

  <section class="card">
    <h2>Export</h2>
    <div class="stack" style="margin-top:12px" role="radiogroup" aria-label="Umfang des Exports">
      <label class="tripopt"><input type="radio" name="exScope" value="full" checked><span><b>Komplette Reise</b><span class="xs muted">Reisedaten mit Packliste &amp; Notizen</span></span></label>
      <label class="tripopt"><input type="radio" name="exScope" value="trip"><span><b>Nur Reisedaten</b><span class="xs muted">Ohne Packliste &amp; Notizen</span></span></label>
      <label class="tripopt"><input type="radio" name="exScope" value="personal"><span><b>Nur Packliste &amp; Notizen</b><span class="xs muted">Z. B. zum Abgleichen mit einem zweiten Handy</span></span></label>
    </div>
    <div class="btns">
      <button class="btn primary" type="button" data-action="export-b64">Als Code kopieren</button>
      <button class="btn" type="button" data-action="export-json">JSON kopieren</button>
      <button class="btn" type="button" data-action="export-file">Datei speichern</button>
      ${navigator.share ? '<button class="btn" type="button" data-action="export-share">Teilen</button>' : ''}
    </div>
    <p class="xs muted" style="margin:10px 0 0">Reisedaten enthalten Buchungsnummern. Nur an vertrauenswürdige Stellen weitergeben. Teilen verschickt den Code als Textdatei, die sich wieder importieren lässt.</p>
  </section>

  <section class="card">
    <h2>Import</h2>
    <p class="small muted" style="margin:6px 0 0">Komplette Reise oder nur Packliste &amp; Notizen einfügen. Dabei kannst du eine neue Reise anlegen oder eine bestehende überschreiben.</p>
    <div class="btns"><a class="btn primary" href="#import">Config importieren</a><a class="btn" href="creator/">Reise im TripCreator anlegen</a></div>
  </section>

  <section class="card">
    <h2>JSON-Editor</h2>
    <p class="xs muted" style="margin:4px 0 8px">Alle Details der aktiven Reise. Wird beim Speichern geprüft.</p>
    <textarea id="jsonEditor" class="mono" spellcheck="false" autocapitalize="off" aria-label="Config als JSON">${esc(JSON.stringify((({ packing, notes, ...x }) => x)(c), null, 2))}</textarea>
    <div class="btns"><button class="btn primary" type="button" data-action="json-save">Prüfen &amp; speichern</button></div>
    <div id="jsonMsg" role="status"></div>
  </section>` : ''}

  <section class="card">
    <h2>Darstellung</h2>
    <div class="stack" style="margin-top:12px" role="radiogroup" aria-label="Farbschema">
      ${th('system', 'Wie System', 'Folgt Hell/Dunkel des Handys')}${th('light', 'Hell', '')}${th('dark', 'Dunkel', '')}
    </div>
    <label class="toggle" style="margin-top:12px"><span>Karte folgt beim Scrollen im Zeitstrahl<span class="xs muted" style="display:block">Aus: Orte nur durch Antippen eines Eintrags zeigen</span></span><input type="checkbox" id="mapFollow" role="switch" ${mapFollow ? 'checked' : ''}></label>
  </section>

  <section class="card">
    <h2>App</h2>
    <div class="btns"><button class="btn" type="button" data-action="refresh">Live-Daten aktualisieren</button>${c ? '<button class="btn" type="button" data-action="clear-cache">Live-Daten-Cache leeren</button>' : ''}</div>
    <p class="xs muted" style="margin:10px 0 0">TravelBuddy · Daten bleiben ausschließlich auf diesem Gerät.<br>Kartendaten: Natural Earth · Flughäfen: OurAirports · Städte: GeoNames (CC BY 4.0)</p>
  </section>`;
}

/* ===================== Import ===================== */
export function importView(hasTrips) {
  return `<h1>${hasTrips ? 'Importieren' : 'Willkommen'}</h1>
  ${hasTrips ? '' : '<p class="muted" style="margin:0">Füge die Config deiner Reise ein, um loszulegen.</p>'}
  <section class="card">
    <h2>Config einfügen</h2>
    <p class="xs muted" style="margin:4px 0 8px">Code (beginnt mit <code>TB1:</code>) oder JSON – komplette Reise oder nur Packliste &amp; Notizen</p>
    <textarea id="importText" class="mono" spellcheck="false" autocapitalize="off" aria-label="Config einfügen" placeholder="TB1:…"></textarea>
    <div class="btns">
      <button class="btn" type="button" data-action="paste">Aus Zwischenablage</button>
      <label class="btn">Datei wählen<input type="file" id="importFile" accept=".json,.txt,application/json,text/plain" hidden></label>
      <button class="btn primary" type="button" data-action="import-check">Prüfen</button>
    </div>
    <div id="importMsg" role="status"></div>
  </section>
  <section class="card"><h2>Noch keine Config?</h2><p class="small muted" style="margin:6px 0 0">Mit dem TripCreator legst du eine Reise Schritt für Schritt an. Die Daten bleiben dabei in deinem Browser.</p><div class="btns"><a class="btn primary" href="creator/">TripCreator öffnen</a></div></section>
  ${hasTrips ? '' : `<section class="card"><h2>Erst mal ausprobieren?</h2><p class="small muted" style="margin:6px 0 0">Lädt eine Beispielreise mit erfundenen Daten.</p><div class="btns"><button class="btn" type="button" data-action="load-example">Beispiel laden</button></div></section>`}`;
}

export function importPreview(cfg, all, matchId) {
  const ev = events(cfg), r = range(cfg, ev);
  const counts = [[cfg.flights.length, 'Flug', 'Flüge'], [cfg.stays.length, 'Unterkunft', 'Unterkünfte'], [cfg.cars.length, 'Mietwagen', 'Mietwagen'],
    [cfg.places.length, 'Ort', 'Orte'], [cfg.packing.length, 'Packlisten-Eintrag', 'Packlisten-Einträge']]
    .filter(([n]) => n).map(([n, s, p]) => `${n} ${n === 1 ? s : p}`).join(' · ');
  const opt = (value, title, sub, checked) => `<label class="tripopt"><input type="radio" name="importTarget" value="${esc(value)}" ${checked ? 'checked' : ''}><span><b>${title}</b>${sub ? `<span class="xs muted">${sub}</span>` : ''}</span></label>`;
  return `<section class="card accent">
    <div class="label">Gefunden</div>
    <h2 style="margin-top:4px">${esc(cfg.trip.title)}</h2>
    <div class="small" style="color:var(--accent-sub)">${r.start ? esc(dateTime(r.start) + ' bis ' + dateTime(r.end)) : 'ohne Termine'}</div>
    <div class="xs" style="color:var(--accent-sub);margin-top:4px">${esc(counts || 'keine Details')}${cfg.notes ? ' · Notizen' : ''}</div>
    ${all.length ? `<p class="small" style="margin:12px 0 6px">Was soll passieren?</p>
    <div class="stack" role="radiogroup" aria-label="Ziel des Imports">
      ${opt('new', 'Als neue Reise anlegen', '', !matchId)}
      ${all.map((t) => opt(t.trip.id, `„${esc(t.trip.title)}“ überschreiben`, t.trip.id === matchId ? 'Gleiche Kennung wie der Import' : '', t.trip.id === matchId)).join('')}
    </div>
    <p class="xs muted" style="margin:8px 0 0">Beim Überschreiben werden alle Reisedaten ersetzt. Packliste und Notizen der Reise bleiben erhalten und werden mit dem Import zusammengeführt.</p>` : ''}
    <div class="btns"><button class="btn primary" type="button" data-action="import-apply">${all.length ? 'Übernehmen' : 'Reise anlegen'}</button></div>
  </section>`;
}

export function personalPreview(inc, all, targetId) {
  return `<section class="card accent">
    <div class="label">Gefunden: Packliste &amp; Notizen</div>
    <div class="small" style="color:var(--accent-sub);margin-top:4px">${inc.packing.length} ${inc.packing.length === 1 ? 'Eintrag' : 'Einträge'}${inc.notes.trim() ? ' · Notizen' : ' · keine Notizen'}${inc.tripTitle ? ` · aus „${esc(inc.tripTitle)}“` : ''}</div>
    ${all.length ? `<p class="small" style="margin:10px 0 6px">Übernehmen in:</p>
    <div class="stack" role="radiogroup" aria-label="Zielreise">${all.map((t) => `
      <label class="tripopt"><input type="radio" name="personalTarget" value="${esc(t.trip.id)}" ${t.trip.id === targetId ? 'checked' : ''}><span><b>${esc(t.trip.title)}</b></span></label>`).join('')}</div>
    <div class="btns"><button class="btn primary" type="button" data-action="import-personal">Weiter</button></div>`
    : '<p class="small" style="margin:10px 0 0">Lege zuerst eine Reise an, dann kannst du Packliste und Notizen übernehmen.</p>'}
  </section>`;
}

export function mergeView(p, cur) {
  const inc = p.inc, newItems = p.newItems;
  const notesDiffer = inc.notes.trim() && inc.notes.trim() !== cur.notes.trim();
  return `<h1>Zusammenführen</h1>
  <p class="muted small" style="margin:0">${p.mode === 'full' ? `Die Reisedaten von „${esc(p.title)}“ werden ersetzt. ` : `Ziel: „${esc(p.title)}“. `}Wähle, was aus Packliste und Notizen übernommen wird.</p>
  <form data-form="merge" class="stack">
  ${newItems.length ? `<section class="card"><h2>Packliste</h2>
    <p class="xs muted" style="margin:4px 0 8px">${cur.packing.length} ${cur.packing.length === 1 ? 'vorhandener Eintrag bleibt' : 'vorhandene Einträge bleiben'}. Neue aus dem Import:</p>
    <ul class="plain">${newItems.map((x, i) => `<li class="check"><input type="checkbox" id="mi${i}" name="item" value="${i}" checked><label for="mi${i}">${esc(x.text)}${x.done ? ' <span class="xs muted">(erledigt)</span>' : ''}</label></li>`).join('')}</ul>
  </section>` : '<section class="card"><h2>Packliste</h2><p class="small muted" style="margin:6px 0 0">Keine neuen Einträge im Import.</p></section>'}
  ${notesDiffer ? `<section class="card"><h2>Notizen</h2>
    <div class="stack" style="margin-top:8px" role="radiogroup" aria-label="Notizen">
      <label class="tripopt"><input type="radio" name="notes" value="append" checked><span><b>Anhängen</b><span class="xs muted">Importierte Notizen unter die vorhandenen setzen</span></span></label>
      <label class="tripopt"><input type="radio" name="notes" value="keep"><span><b>Behalten</b><span class="xs muted">Vorhandene Notizen unverändert lassen</span></span></label>
      <label class="tripopt"><input type="radio" name="notes" value="replace"><span><b>Ersetzen</b><span class="xs muted">Nur die importierten Notizen verwenden</span></span></label>
    </div>
    <details><summary class="small muted">Importierte Notizen ansehen</summary><pre class="notesprev">${esc(inc.notes)}</pre></details>
  </section>` : ''}
  <div class="btns"><button class="btn primary" type="submit">Übernehmen</button><a class="btn" href="#einstellungen">Abbrechen</a></div>
  </form>`;
}
