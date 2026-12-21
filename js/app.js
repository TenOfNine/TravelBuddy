// Steuerung: Navigation, Aktionen, Import/Export.
import { $, $$, esc, toast, copyText, ago, store } from './util.js';
import { normalize, normalizePersonal, newPackItems, normText } from './model.js';
import { trips } from './state.js';
import { encodeConfig, decodeConfig } from './codec.js';
import * as live from './live.js';
import * as V from './views.js';
import { events } from './model.js';
import { loadWorld, loadAirports, loadCities, buildScene, MapView, countryAt, mainBox } from './map.js';

let pending = null;      // geprüfter, noch nicht gespeicherter Import
let prepared = null;     // vorbereiteter Export (für Teilen ohne Verzögerung)
let refreshing = false;
let mapCleanup = null;   // räumt Karten und Scroll-Listener der vorigen Ansicht auf
let renderToken = 0;

/* ---------- Farbschema ---------- */
// 'system' folgt prefers-color-scheme, 'light'/'dark' überschreiben es (data-theme am <html>).
function applyTheme() {
  const t = store.get('tb.theme', 'system');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const head = getComputedStyle(document.documentElement).getPropertyValue('--head').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', head || '#0B0F14');
}
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme);

/* ---------- Easter Egg: 7× auf „Übersicht“ tippen ---------- */
const WURST = `<svg viewBox="0 0 240 110" aria-hidden="true">${'<defs> <linearGradient id="haut" x1="0" y1="0" x2="0" y2="1"> <stop offset="0" stop-color="#D88A4A"/><stop offset=".55" stop-color="#B5652A"/><stop offset="1" stop-color="#8A4519"/> </linearGradient> </defs> <path d="M34 72 Q120 22 206 72" fill="none" stroke="#6B3410" stroke-width="40" stroke-linecap="round"/> <path d="M34 72 Q120 22 206 72" fill="none" stroke="url(#haut)" stroke-width="34" stroke-linecap="round"/> <path d="M52 60 Q120 26 188 60" fill="none" stroke="#F2B27A" stroke-width="6" stroke-linecap="round" opacity=".55"/> <g stroke="#5A2A0C" stroke-width="5" stroke-linecap="round" opacity=".75"> <path d="M70 46 l14 18"/><path d="M98 38 l14 18"/><path d="M126 36 l14 18"/><path d="M154 40 l14 18"/> </g> <path d="M60 50 q8 -10 16 -2 t16 -4 t16 -2 t16 0 t16 2 t16 4 t16 6" fill="none" stroke="#F5C518" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/> <circle cx="17" cy="80" r="5" fill="#6B3410"/><circle cx="223" cy="80" r="5" fill="#6B3410"/>'}</svg>`;
let wurstTaps = 0, wurstLast = 0;
function wurstTap() {
  const now = Date.now();
  wurstTaps = now - wurstLast < 1500 ? wurstTaps + 1 : 1;
  wurstLast = now;
  if (wurstTaps < 7) return;
  wurstTaps = 0;
  const el = document.createElement('div');
  el.className = 'wurst-fly';
  el.innerHTML = WURST;
  document.body.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
  setTimeout(() => el.remove(), 4000);
  toast('Mahlzeit!');
}

/* ---------- Navigation ---------- */
function tabsFor(c) {
  const f = c.features;
  const t = [['uebersicht', 'Übersicht']];
  if (f.timeline) t.push(['zeitstrahl', 'Zeitstrahl']);
  if (['flights', 'stays', 'cars', 'infos', 'packing', 'notes'].some((k) => f[k])) t.push(['reise', 'Reise']);
  if (c.location && (f.weather || f.aurora || f.sun)) t.push(['wetter', V.weatherTitle(c)]);
  return t;
}

function render() {
  const c = trips.active();
  let route = location.hash.slice(1) || 'uebersicht';
  if (!c && !['import', 'einstellungen'].includes(route)) route = 'import';
  if (route === 'merge' && !pending?.newItems) route = 'einstellungen';
  const tabs = c ? tabsFor(c) : [];
  if (c && !['einstellungen', 'import', 'merge'].includes(route) && !tabs.some(([k]) => k === route)) route = 'uebersicht';

  const st = c ? trips.state(c.trip.id) : null;
  const view = $('#view');
  const keep = route === render.last ? window.scrollY : 0;
  let html;
  try {
    switch (route) {
      case 'zeitstrahl': html = V.timeline(c); break;
      case 'reise': html = V.trip(c, st); break;
      case 'wetter': html = V.weather(c); break;
      case 'einstellungen': html = V.settings(c, trips.list(), c?.trip.id, store.get('tb.theme', 'system'), store.get('tb.mapFollow', true)); break;
      case 'import': html = V.importView(!!c); break;
      case 'merge': html = V.mergeView(pending, trips.state(pending.targetId)); break;
      default: html = V.overview(c, st);
    }
  } catch (e) {
    console.error(e);
    html = `<section class="card"><h2>Fehler beim Anzeigen</h2><p class="small muted">${esc(e.message)}</p><a class="btn" href="#einstellungen">Zu den Einstellungen</a></section>`;
  }
  view.innerHTML = html;

  const nav = $('#tabs');
  nav.hidden = !c;
  nav.style.gridTemplateColumns = `repeat(${tabs.length || 1}, minmax(0, 1fr))`;
  nav.innerHTML = tabs.map(([k, label]) => `<a href="#${k}" ${k === route ? 'class="active" aria-current="page"' : ''}>${esc(label)}</a>`).join('');
  $('#gear').classList.toggle('active', route === 'einstellungen');
  $('#gear').hidden = !c && route === 'import' && !trips.list().length;
  document.title = c ? `${c.trip.title} · TravelBuddy` : 'TravelBuddy';
  window.scrollTo(0, keep);
  render.last = route;
  setStamp();
  mountMaps(c, ++renderToken);
  // Übergabe aus dem TripCreator (gleicher Browser): Code vorbefüllen und prüfen
  if (route === 'import') {
    const inc = store.get('tb.incoming', null);
    if (inc) { store.del('tb.incoming'); $('#importText').value = inc; importCheck(inc); }
  }
  if (route === 'einstellungen' && c) prepareExport();
}

function setStamp() {
  const c = trips.active();
  const W = c ? live.cache.weather(c.trip.id) : null;
  $('#stamp').textContent = c ? (W?.at ? `Live-Daten ${ago(W.at)}` : c.trip.title) : 'TravelBuddy';
  const b = $('#net'), on = navigator.onLine;
  b.classList.toggle('on', on);
  b.textContent = refreshing ? '↻ Lädt …' : on ? '● Online' : '● Offline';
}

async function refresh(manual) {
  const c = trips.active();
  if (!c || refreshing) return;
  if (!navigator.onLine) { if (manual) toast('Keine Verbindung – zeige letzten Stand'); return; }
  refreshing = true; setStamp();
  const r = await live.refresh(c);
  refreshing = false;
  if (manual) toast(r.total === 0 ? 'Keine Live-Daten aktiviert' : r.ok === r.total ? 'Aktualisiert' : `${r.ok} von ${r.total} Quellen aktualisiert`);
  const typing = ['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName);
  if (!typing) render(); else setStamp();
}

/* ---------- Karten ---------- */
async function mountMaps(c, token) {
  mapCleanup?.(); mapCleanup = null;
  const tl = $('#tlMap'), ov = $('#ovMap');
  if (!c || (!tl && !ov)) return;
  document.documentElement.style.setProperty('--headh', `${$('.top').offsetHeight}px`);
  let world, airports;
  try { [world, airports] = await Promise.all([loadWorld(), loadAirports()]); }
  catch { (tl || ov).innerHTML = '<div class="mapload">Karte noch nicht geladen – einmal mit Internet öffnen</div>'; return; }
  if (token !== renderToken) return;   // inzwischen neu gezeichnet
  const ev = events(c);
  const scene = buildScene(c, ev, airports);
  const dest = c.location ? countryAt(world, c.location.lat, c.location.lon) : null;
  const views = [];

  if (ov) {
    const mv = new MapView(ov, world, { interactive: false, dest, label: `Kartenvorschau ${dest?.n || ''}`.trim() });
    mv.setScene(scene);
    if (dest) mv.fit(mainBox(dest), 8); else mv.fitAll();
    views.push(mv);
  }

  if (tl) {
    if (!scene.points.length) { tl.innerHTML = '<div class="mapload">Keine Orte mit Koordinaten in dieser Reise</div>'; return; }
    const mv = new MapView(tl, world, { interactive: true, dest, label: 'Karte aller Orte der Reise' });
    mv.setScene(scene); mv.fitAll();
    views.push(mv);
    const follow = store.get('tb.mapFollow', true);   // Karte folgt dem Scrollen (sonst nur per Antippen)
    const lis = $$('.tl li[data-ev]');
    const smooth = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cur = -1;
    const activate = (i, zoom = true) => {
      if (i === cur) return; cur = i;
      lis.forEach((li) => li.classList.toggle('active', +li.dataset.ev === i));
      if (zoom) mv.focusEvent(i, smooth());
      else mv.highlight(scene.evPoint[i], scene.routes.flatMap((r, ri) => (r.events.includes(i) ? [ri] : [])), false, false);
    };
    // Aktiv ist der Eintrag an der „Lese-Linie“. Sie sitzt knapp unter der Karte und wandert gegen Ende
    // der Liste nach unten – so werden auch die letzten Einträge aktiv, ohne leeren Platz anzuhängen.
    const pick = (zoom = true) => {
      const top = tl.getBoundingClientRect().bottom + 40;
      const bottom = window.innerHeight - 110;
      const rest = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
      const range = Math.max(1, bottom - top);
      const line = rest < range ? top + (1 - rest / range) * (bottom - top) : top;
      let best = lis[0];
      for (const li of lis) { if (li.getBoundingClientRect().top <= line) best = li; else break; }
      if (best) activate(+best.dataset.ev, zoom);
    };
    const scrollToEv = (i) => {
      const li = lis.find((x) => +x.dataset.ev === i); if (!li) return;
      activate(i);
      const off = li.getBoundingClientRect().top - tl.getBoundingClientRect().bottom - 16;
      if (follow) { ignoreUntil = performance.now() + 900; window.scrollBy({ top: off, behavior: smooth() ? 'smooth' : 'auto' }); }
      else if (li.getBoundingClientRect().top < tl.getBoundingClientRect().bottom || li.getBoundingClientRect().bottom > window.innerHeight - 100) {
        window.scrollBy({ top: off, behavior: smooth() ? 'smooth' : 'auto' });
      }
    };
    let raf = 0, ignoreUntil = 0;
    const onScroll = () => { if (performance.now() < ignoreUntil) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => pick()); };
    const onClick = (e) => { const li = e.target.closest('.tl li[data-ev]'); if (li) scrollToEv(+li.dataset.ev); };
    const onKey = (e) => { const li = e.target.closest?.('.tl li[data-ev]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); scrollToEv(+li.dataset.ev); } };
    mv.onPointTap = (pi) => scrollToEv(scene.points[pi].events[0]);
    if (follow) window.addEventListener('scroll', onScroll, { passive: true });
    $('#view').addEventListener('click', onClick);
    $('#view').addEventListener('keydown', onKey);
    if (follow) pick(false);   // beim Öffnen Gesamtansicht behalten, erst beim Scrollen zoomen
    views.cleanup = () => { window.removeEventListener('scroll', onScroll); $('#view').removeEventListener('click', onClick); $('#view').removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }
  loadCities().then((list) => { if (token === renderToken) views.forEach((v) => v.setCities(list)); });
  mapCleanup = () => { views.cleanup?.(); views.forEach((v) => v.destroy()); };
}

/* ---------- Import ---------- */
function msg(id, text, ok) {
  const el = $(id); if (!el) return;
  el.innerHTML = text ? `<div class="${ok ? 'okmsg' : 'warn'}">${esc(text)}</div>` : '';
}

async function importCheck(text) {
  try {
    const raw = await decodeConfig(text);
    $('#importPreview')?.remove();
    msg('#importMsg', '');
    let html;
    if (raw?.kind === 'personal') {
      const inc = normalizePersonal(raw);
      const all = trips.list();
      const target = all.some((t) => t.trip.id === inc.tripId) ? inc.tripId : trips.activeId();
      pending = { mode: 'personal', inc };
      html = V.personalPreview(inc, all, target);
    } else {
      const cfg = normalize(raw);
      const match = trips.all()[cfg.trip.id] ? cfg.trip.id : null;
      pending = { mode: 'full', cfg, inc: { packing: cfg.packing, notes: cfg.notes } };
      html = V.importPreview(cfg, trips.list(), match);
    }
    $('#importMsg').insertAdjacentHTML('afterend', `<div id="importPreview">${html}</div>`);
    $('#importPreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    pending = null; $('#importPreview')?.remove();
    msg('#importMsg', `Config konnte nicht gelesen werden: ${e.message}`);
  }
}

function importAsNew() {
  const cfg = pending.cfg;
  cfg.trip.id = trips.uniqueId(cfg.trip.id);
  trips.save(cfg);
  trips.setState(cfg.trip.id, { packing: cfg.packing, notes: cfg.notes });
  trips.setActive(cfg.trip.id);
  pending = null;
  toast(`„${cfg.trip.title}“ angelegt`);
  location.hash = '#uebersicht';
  refresh();
}

/** Packliste/Notizen gegen eine vorhandene Reise abgleichen; bei Bedarf Auswahl anzeigen. */
function startMerge(targetId, title) {
  const cur = trips.state(targetId);
  pending.targetId = targetId; pending.title = title;
  const newItems = newPackItems(cur.packing, pending.inc.packing);
  const notesDiffer = pending.inc.notes.trim() && pending.inc.notes.trim() !== cur.notes.trim();
  if (!newItems.length && !notesDiffer) {
    if (pending.mode === 'personal') { pending = null; toast('Nichts Neues – alles schon vorhanden'); return; }
    return finishMerge(cur);
  }
  // Ziel hat noch nichts: direkt übernehmen, ohne Rückfrage
  if (!cur.packing.length && !cur.notes.trim()) return finishMerge({ packing: newItems, notes: pending.inc.notes });
  pending.newItems = newItems;
  location.hash = '#merge';
}

function finishMerge(state) {
  const p = pending;
  if (p.mode === 'full') {
    trips.save(p.cfg);
    live.cache.drop(p.targetId);
  }
  trips.setState(p.targetId, state);
  trips.setActive(p.targetId);
  pending = null;
  toast(p.mode === 'full' ? `„${p.title}“ aktualisiert` : `Packliste & Notizen in „${p.title}“ übernommen`);
  location.hash = p.mode === 'full' ? '#uebersicht' : '#reise';
  if (p.mode === 'full') refresh();
}

/* ---------- Export ---------- */
function exportPayload() {
  const c = trips.active(); if (!c) return null;
  const scope = $('input[name="exScope"]:checked')?.value || 'full';
  if (scope === 'personal') {
    const st = trips.state(c.trip.id);
    return { scope, base: `${c.trip.id}.packliste`, title: `Packliste & Notizen – ${c.trip.title}`,
      data: { schema: 1, kind: 'personal', tripId: c.trip.id, tripTitle: c.trip.title, packing: st.packing, notes: st.notes } };
  }
  return { scope, base: c.trip.id, title: c.trip.title, data: trips.exportable(c.trip.id, scope === 'full') };
}

// Teilen braucht eine frische Nutzeraktion. Deshalb wird der Code vorab erzeugt,
// damit beim Tippen auf „Teilen“ nichts mehr berechnet werden muss.
async function prepareExport() {
  const p = exportPayload(); if (!p) return;
  const code = await encodeConfig(p.data);
  prepared = { ...p, code, json: JSON.stringify(p.data, null, 2) };
}

async function exportData(kind) {
  if (kind === 'share') return shareExport();
  const p = exportPayload(); if (!p) return;
  const json = JSON.stringify(p.data, null, 2);
  if (kind === 'b64') return toast(await copyText(await encodeConfig(p.data)) ? 'Code kopiert' : 'Kopieren nicht möglich');
  if (kind === 'json') return toast(await copyText(json) ? 'JSON kopiert' : 'Kopieren nicht möglich');
  const file = new File([json], `${p.base}.travelbuddy.json`, { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function shareExport() {
  const p = prepared;
  if (!p || p.scope !== ($('input[name="exScope"]:checked')?.value || 'full')) {
    toast('Export wird vorbereitet – bitte gleich nochmal tippen'); prepareExport(); return;
  }
  // Android teilt keine .json-Dateien, daher als Textdatei mit dem Code (lässt sich wieder importieren)
  const file = new File([p.code], `${p.base}.travelbuddy.txt`, { type: 'text/plain' });
  const payload = navigator.canShare?.({ files: [file] }) ? { files: [file], title: p.title } : { title: p.title, text: p.code };
  navigator.share(payload).catch((e) => { if (e?.name !== 'AbortError') toast(`Teilen nicht möglich: ${e?.message || e}`); });
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', async (e) => {
  const cp = e.target.closest('[data-copy]');
  if (cp) { toast(await copyText(cp.dataset.copy) ? 'Kopiert' : 'Kopieren nicht möglich'); return; }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const c = trips.active();
  switch (el.dataset.action) {
    case 'refresh': return refresh(true);
    case 'pack-del': {
      const s = trips.state(c.trip.id); s.packing.splice(+el.dataset.i, 1); trips.setState(c.trip.id, s); return render();
    }
    case 'trip-delete':
      if (confirm(`„${c.trip.title}“ mit Packliste und Notizen von diesem Gerät löschen? Das lässt sich nicht rückgängig machen.`)) {
        trips.remove(c.trip.id); live.cache.drop(c.trip.id); toast('Reise gelöscht');
        location.hash = trips.list().length ? '#einstellungen' : '#import'; render();
      }
      return;
    case 'export-b64': return exportData('b64');
    case 'export-json': return exportData('json');
    case 'export-file': return exportData('file');
    case 'export-share': return exportData('share');
    case 'clear-cache': live.cache.drop(c.trip.id); toast('Cache geleert'); return render();
    case 'json-save': {
      try {
        const cfg = normalize(JSON.parse($('#jsonEditor').value));
        if (cfg.trip.id !== c.trip.id) {
          if (trips.all()[cfg.trip.id]) throw new Error(`Die Kennung „${cfg.trip.id}“ ist schon vergeben.`);
          trips.setState(cfg.trip.id, trips.state(c.trip.id)); trips.remove(c.trip.id);
        }
        trips.save(cfg); trips.setActive(cfg.trip.id);
        toast('Gespeichert'); render();
      } catch (err) { msg('#jsonMsg', `Nicht gespeichert: ${err.message}`); }
      return;
    }
    case 'paste': {
      try { $('#importText').value = await navigator.clipboard.readText(); } catch { toast('Zugriff auf Zwischenablage nicht erlaubt'); }
      return;
    }
    case 'import-check': return importCheck($('#importText').value);
    case 'import-new': return importAsNew();
    case 'import-apply': {
      const target = $('input[name="importTarget"]:checked')?.value || 'new';
      if (target === 'new') return importAsNew();
      const old = trips.all()[target];
      if (!old) return toast('Reise nicht gefunden');
      if (!confirm(`„${old.trip.title}“ wird durch „${pending.cfg.trip.title}“ ersetzt. Packliste und Notizen bleiben erhalten. Fortfahren?`)) return;
      pending.cfg.trip.id = target;   // Kennung der überschriebenen Reise behalten
      return startMerge(target, pending.cfg.trip.title);
    }
    case 'import-personal': {
      const id = $('input[name="personalTarget"]:checked')?.value; if (!id) return toast('Bitte eine Reise wählen');
      return startMerge(id, trips.all()[id]?.trip.title || id);
    }
    case 'load-example': {
      try { const r = await fetch('examples/beispiel.json'); $('#importText').value = await r.text(); importCheck($('#importText').value); }
      catch { toast('Beispiel konnte nicht geladen werden'); }
      return;
    }
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target, c = trips.active();
  if (t.matches('[data-pack]')) {
    const s = trips.state(c.trip.id); s.packing[+t.dataset.pack].done = t.checked; trips.setState(c.trip.id, s);
  } else if (t.matches('[data-feature]')) {
    const all = trips.all(); all[c.trip.id].features = { ...c.features, [t.dataset.feature]: t.checked };
    trips.save(all[c.trip.id]); render();
  } else if (t.id === 'mapFollow') {
    store.set('tb.mapFollow', t.checked);
  } else if (t.name === 'theme') {
    store.set('tb.theme', t.value); applyTheme();
  } else if (t.name === 'exScope') {
    prepareExport();
  } else if (t.name === 'activeTrip') {
    trips.setActive(t.value); toast('Aktive Reise gewechselt'); render(); refresh();
  } else if (t.id === 'importFile' && t.files?.[0]) {
    $('#importText').value = await t.files[0].text(); importCheck($('#importText').value);
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'notes') { const id = trips.activeId(); const s = trips.state(id); s.notes = e.target.value; trips.setState(id, s); }
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]'); if (!form) return;
  e.preventDefault();
  const c = trips.active();
  const fd = new FormData(form);
  if (form.dataset.form === 'pack') {
    const text = String(fd.get('text') || '').trim(); if (!text) return;
    const s = trips.state(c.trip.id);
    if (s.packing.some((p) => normText(p.text) === normText(text))) return toast('Steht schon auf der Liste');
    s.packing.push({ text, done: false }); trips.setState(c.trip.id, s); render();
    $('[data-form="pack"] input')?.focus();
  } else if (form.dataset.form === 'basics') {
    try {
      const raw = trips.exportable(c.trip.id, false);
      raw.trip.title = String(fd.get('title')).trim();
      raw.trip.subtitle = String(fd.get('subtitle')).trim() || undefined;
      raw.trip.tz = String(fd.get('tz')).trim(); raw.trip.homeTz = String(fd.get('homeTz')).trim();
      const lat = String(fd.get('lat')).replace(',', '.').trim(), lon = String(fd.get('lon')).replace(',', '.').trim();
      if (lat || lon) raw.location = { ...(raw.location || {}), name: String(fd.get('locName')).trim(), lat: Number(lat), lon: Number(lon) };
      else delete raw.location;
      const cfg = normalize(raw); cfg.trip.id = c.trip.id;
      trips.save(cfg); live.cache.drop(c.trip.id); toast('Gespeichert'); render(); refresh();
    } catch (err) { toast(err.message); }
  } else if (form.dataset.form === 'merge') {
    const cur = trips.state(pending.targetId);
    const picked = fd.getAll('item').map(Number).map((i) => pending.newItems[i]);
    const mode = fd.get('notes') || 'keep';
    const inc = pending.inc.notes.trim();
    const notes = mode === 'replace' ? inc : mode === 'append' ? [cur.notes.trim(), inc].filter(Boolean).join('\n\n— Import —\n') : cur.notes;
    finishMerge({ packing: [...cur.packing, ...picked], notes });
  }
});

window.addEventListener('hashchange', render);
window.addEventListener('online', () => { setStamp(); refresh(); });
window.addEventListener('offline', setStamp);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const c = trips.active(); const at = c ? live.cache.weather(c.trip.id)?.at || 0 : 0;
  if (Date.now() - at > 20 * 60000) refresh(); else render();
});
setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 30 * 60000);
$('#net').addEventListener('click', () => refresh(true));
$('#tabs').addEventListener('click', (e) => { if (e.target.closest('a[href="#uebersicht"]')) wurstTap(); });

applyTheme();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
render();
refresh();
// für Tests/Debugging
window.__tb = { store };
