// Offline-Karte: Ländergrenzen (Natural Earth 1:50m) und Flughäfen (OurAirports) liegen in /data,
// vorprojiziert in Web-Mercator. Die Welt ist 1000 Einheiten breit; Bildschirm = Welt · k + (tx, ty).
import { esc } from './util.js';

let worldP = null, airportsP = null;
export const loadWorld = () => (worldP ||= fetch('data/world.json').then((r) => r.json()));
export const loadAirports = () => (airportsP ||= fetch('data/airports.json').then((r) => r.json()).then((d) => d.a || {}));

export function merc(lat, lon) {
  const la = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  return [(lon + 180) / 360 * 1000, (1 - Math.log(Math.tan(Math.PI / 4 + la / 2)) / Math.PI) / 2 * 1000];
}

const KIND_VAR = { flight: 'var(--k-flight)', car: 'var(--k-car)', stay: 'var(--k-stay)', shop: 'var(--k-shop)', fuel: 'var(--k-car)', other: 'var(--k-other)' };
const IATA_IN_TEXT = /\(([A-Z]{3})\)/;

/** Koordinaten zu einem Ortshinweis aus dem Datenmodell. */
function resolve(hint, airports, c) {
  if (!hint) return null;
  if (typeof hint.lat === 'number' && typeof hint.lon === 'number') return { lat: hint.lat, lon: hint.lon, name: hint.name || '' };
  const code = (hint.iata || (IATA_IN_TEXT.exec(hint.text || '') || [])[1] || '').toUpperCase();
  const a = code && airports[code];
  if (a) return { lat: a[0], lon: a[1], name: hint.name || `${a[2]} (${code})` };
  if (hint.fallbackLocation && c.location) return { lat: c.location.lat, lon: c.location.lon, name: hint.name || c.location.name || '' };
  return null;
}

/**
 * Baut die Kartenszene aus den Zeitstrahl-Ereignissen:
 * points  – eindeutige Orte mit den zugehörigen Ereignis-Indizes
 * routes  – Flugstrecken (je Leg) und Landwege zwischen aufeinanderfolgenden Orten
 * evPoint – Index des Orts je Ereignis (oder -1)
 */
export function buildScene(c, events, airports) {
  const points = [], evPoint = [], routes = [];
  const key = (g) => `${g.lat.toFixed(3)},${g.lon.toFixed(3)}`;
  const byKey = new Map();
  events.forEach((e, i) => {
    const g = resolve(e.geo, airports, c);
    if (!g) { evPoint.push(-1); return; }
    let pi = byKey.get(key(g));
    if (pi == null) {
      const [x, y] = merc(g.lat, g.lon);
      pi = points.length; byKey.set(key(g), pi);
      points.push({ x, y, lat: g.lat, lon: g.lon, name: g.name, kind: e.kind, events: [] });
    }
    points[pi].events.push(i);
    if (points[pi].kind !== 'stay' && e.kind === 'stay') points[pi].kind = 'stay';
    evPoint.push(pi);
  });
  // Flugstrecken: Abflug und Ankunft desselben Legs
  const legs = new Map();
  events.forEach((e, i) => { if (e.leg != null) { const l = legs.get(e.leg) || []; l.push(i); legs.set(e.leg, l); } });
  for (const [, idx] of legs) {
    const [a, b] = idx.map((i) => evPoint[i]);
    if (a >= 0 && b >= 0 && a !== b) routes.push({ a, b, kind: 'flight', events: idx });
  }
  // Landwege: aufeinanderfolgende Orte, die nicht durch einen Flug verbunden sind
  let prev = -1, prevEv = -1;
  events.forEach((e, i) => {
    const p = evPoint[i];
    if (p < 0) return;
    if (prev >= 0 && p !== prev && !(e.leg != null && events[prevEv]?.leg === e.leg)) {
      const isFlightGap = events[prevEv]?.kind === 'flight' && e.kind === 'flight';
      if (!isFlightGap && !routes.some((r) => r.kind === 'ground' && ((r.a === prev && r.b === p) || (r.a === p && r.b === prev)))) {
        routes.push({ a: prev, b: p, kind: 'ground', events: [prevEv, i] });
      }
    }
    prev = p; prevEv = i;
  });
  // Zusätzliche Orte (Karten-Shortcuts) mit Koordinaten
  const extras = (c.features.places ? c.places : []).filter((p) => typeof p.lat === 'number' && typeof p.lon === 'number')
    .map((p) => { const [x, y] = merc(p.lat, p.lon); return { x, y, name: p.name, kind: p.kind || 'other' }; })
    .filter((p) => !points.some((q) => Math.abs(q.x - p.x) < 0.05 && Math.abs(q.y - p.y) < 0.05));
  return { points, routes, evPoint, extras };
}

/* ---------- Zielland ---------- */
function rings(d) {
  return d.split('M').filter(Boolean).map((s) => s.replace(/[LZ]/g, ' ').trim().split(/\s+/).map(Number));
}
function inRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function countryAt(world, lat, lon) {
  const [x, y] = merc(lat, lon);
  return world.countries.find((ct) => x >= ct.b[0] && x <= ct.b[2] && y >= ct.b[1] && y <= ct.b[3]
    && rings(ct.d).some((r) => inRing(x, y, r))) || null;
}
/** Begrenzungsrahmen des Hauptgebiets eines Landes (größter Ring, ohne ferne Überseegebiete). */
export function mainBox(ct) {
  let best = null, area = -1;
  for (const r of rings(ct.d)) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
    const a = (x1 - x0) * (y1 - y0);
    if (a > area) { area = a; best = [x0, y0, x1, y1]; }
  }
  return best;
}

/* ---------- Kartenansicht ---------- */
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class MapView {
  constructor(el, world, { interactive = true, dest = null, label = 'Karte' } = {}) {
    this.el = el; this.world = world; this.interactive = interactive;
    this.k = 1; this.tx = 0; this.ty = 0;
    this.scene = { points: [], routes: [], extras: [] };
    this.active = { point: -1, routes: [] };
    this.onPointTap = null;
    el.innerHTML = `<svg class="map" role="img" aria-label="${esc(label)}">
      <rect class="sea" width="100%" height="100%"></rect>
      <g class="world">${world.countries.map((ct) => `<path d="${ct.d}" class="${dest && ct.id === dest.id ? 'dest' : ''}" vector-effect="non-scaling-stroke"></path>`).join('')}</g>
      <g class="overlay"></g>
    </svg>${interactive ? '<div class="mapctl"><button type="button" data-z="1" aria-label="Hineinzoomen">+</button><button type="button" data-z="-1" aria-label="Herauszoomen">−</button><button type="button" data-z="0" aria-label="Alle Orte zeigen">⤢</button></div>' : ''}`;
    this.svg = el.querySelector('svg'); this.gWorld = el.querySelector('.world'); this.gOver = el.querySelector('.overlay');
    this.size();
    this.ro = new ResizeObserver(() => { const cx = this.center(); this.size(); this.centerOn(cx[0], cx[1], this.k, false); });
    this.ro.observe(el);
    if (interactive) this.bind();
  }

  size() { this.w = this.el.clientWidth || 300; this.h = this.el.clientHeight || 200; }
  center() { return [(this.w / 2 - this.tx) / this.k, (this.h / 2 - this.ty) / this.k]; }
  minK() { return this.w / 1000; }
  clampK(k) { return Math.max(this.minK(), Math.min(4000, k)); }

  setScene(scene) { this.scene = scene; this.draw(); }

  /** Rahmen (Weltkoordinaten) einpassen. */
  fit(box, pad = 28, animate = false) {
    let [x0, y0, x1, y1] = box;
    const minSpan = 1.2;   // ca. 50 km – nie extrem weit hineinzoomen
    if (x1 - x0 < minSpan) { const m = (x0 + x1) / 2; x0 = m - minSpan / 2; x1 = m + minSpan / 2; }
    if (y1 - y0 < minSpan) { const m = (y0 + y1) / 2; y0 = m - minSpan / 2; y1 = m + minSpan / 2; }
    const k = this.clampK(Math.min((this.w - 2 * pad) / (x1 - x0), (this.h - 2 * pad) / (y1 - y0)));
    this.centerOn((x0 + x1) / 2, (y0 + y1) / 2, k, animate);
  }
  fitAll(animate = false) {
    const pts = this.scene.points;
    if (!pts.length) return this.fit([0, 0, 1000, 1000]);
    this.fit(this.boxOf(pts.map((p) => [p.x, p.y])), 28, animate);
  }
  boxOf(list) {
    return [Math.min(...list.map((p) => p[0])), Math.min(...list.map((p) => p[1])), Math.max(...list.map((p) => p[0])), Math.max(...list.map((p) => p[1]))];
  }

  centerOn(x, y, k, animate) {
    const to = { k, tx: this.w / 2 - x * k, ty: this.h / 2 - y * k };
    if (!animate || reduceMotion()) { Object.assign(this, to); return this.apply(); }
    const from = { k: this.k, tx: this.tx, ty: this.ty }, t0 = performance.now(), dur = 450;
    cancelAnimationFrame(this.anim);
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      // Zoom logarithmisch interpolieren, Mittelpunkt linear
      const k2 = from.k * Math.pow(to.k / from.k, e);
      const cx0 = (this.w / 2 - from.tx) / from.k, cy0 = (this.h / 2 - from.ty) / from.k;
      const cx = cx0 + (x - cx0) * e, cy = cy0 + (y - cy0) * e;
      this.k = k2; this.tx = this.w / 2 - cx * k2; this.ty = this.h / 2 - cy * k2; this.apply();
      if (p < 1) this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  apply() {
    // Horizontal endlos ist nicht nötig – Ansicht im Weltbereich halten
    this.gWorld.setAttribute('transform', `translate(${this.tx} ${this.ty}) scale(${this.k})`);
    this.draw();
  }

  scr(p) { return [p.x * this.k + this.tx, p.y * this.k + this.ty]; }

  draw() {
    const { points, routes, extras } = this.scene, act = this.active;
    let html = '';
    for (const [ri, r] of routes.entries()) {
      const [x1, y1] = this.scr(points[r.a]), [x2, y2] = this.scr(points[r.b]);
      const on = act.routes.includes(ri);
      if (r.kind === 'flight') {
        // leicht gebogene Flugbahn
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
        const off = Math.min(60, len * 0.18), cx = mx - dy / len * off, cy = my + dx / len * off;
        html += `<path class="route flight${on ? ' on' : ''}" d="M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}"></path>`;
      } else {
        html += `<line class="route ground${on ? ' on' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"></line>`;
      }
    }
    for (const p of extras) {
      const [x, y] = this.scr(p);
      html += `<circle class="extra" cx="${x}" cy="${y}" r="3.5" style="fill:${KIND_VAR[p.kind] || KIND_VAR.other}"><title>${esc(p.name)}</title></circle>`;
    }
    points.forEach((p, i) => {
      if (i === act.point) return;
      const [x, y] = this.scr(p);
      html += `<g class="pt" data-pt="${i}"><circle cx="${x}" cy="${y}" r="12" class="hit"></circle><circle cx="${x}" cy="${y}" r="5.5" class="dotm" style="fill:${KIND_VAR[p.kind] || KIND_VAR.other}"></circle></g>`;
    });
    if (act.point >= 0 && points[act.point]) {
      const p = points[act.point], [x, y] = this.scr(p), col = KIND_VAR[p.kind] || KIND_VAR.other;
      const label = esc(p.name || '');
      const right = x < this.w - 140;
      html += `<g class="pt active" data-pt="${act.point}">
        <circle cx="${x}" cy="${y}" r="16" class="halo" style="fill:${col}"></circle>
        <circle cx="${x}" cy="${y}" r="8" class="dotm" style="fill:${col}"></circle>
        ${label ? `<text x="${right ? x + 14 : x - 14}" y="${y - 12}" text-anchor="${right ? 'start' : 'end'}" class="lbl">${label}</text>` : ''}
      </g>`;
    }
    this.gOver.innerHTML = html;
  }

  /** Hebt den Ort eines Ereignisses hervor und holt ihn bei Bedarf ins Bild. */
  highlight(pointIdx, routeIdx = [], animate = true, ensure = true) {
    this.active = { point: pointIdx, routes: routeIdx };
    this.draw();
    const pts = [];
    if (pointIdx >= 0) pts.push(this.scene.points[pointIdx]);
    routeIdx.forEach((ri) => { const r = this.scene.routes[ri]; pts.push(this.scene.points[r.a], this.scene.points[r.b]); });
    if (!pts.length || !ensure) return;
    const m = 0.06, inView = pts.every((p) => { const [x, y] = this.scr(p); return x > this.w * m && x < this.w * (1 - m) && y > this.h * m && y < this.h * (1 - m); });
    if (inView) return;
    const box = this.boxOf(pts.map((p) => [p.x, p.y]));
    const needK = Math.min((this.w - 60) / Math.max(1e-6, box[2] - box[0]), (this.h - 60) / Math.max(1e-6, box[3] - box[1]));
    this.centerOn((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, this.clampK(Math.min(this.k, needK)), animate);
  }

  bind() {
    const ptrs = new Map();
    let last = null, moved = 0;
    const svg = this.svg;
    svg.addEventListener('pointerdown', (e) => {
      svg.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); moved = 0; last = null;
      cancelAnimationFrame(this.anim);
    });
    svg.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
      const ps = [...ptrs.values()];
      const cx = ps.reduce((a, p) => a + p[0], 0) / ps.length, cy = ps.reduce((a, p) => a + p[1], 0) / ps.length;
      const dist = ps.length > 1 ? Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) : 0;
      if (last && last.n === ps.length) {
        let k = this.k;
        if (ps.length > 1 && last.dist) k = this.clampK(this.k * dist / last.dist);
        // Punkt unter dem Mittelpunkt festhalten
        const wx = (last.cx - this.tx) / this.k, wy = (last.cy - this.ty) / this.k;
        this.k = k; this.tx = cx - wx * k; this.ty = cy - wy * k;
        moved += Math.abs(cx - last.cx) + Math.abs(cy - last.cy);
        this.apply();
      }
      last = { cx, cy, dist, n: ps.length };
    });
    const up = (e) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId); last = null;
      if (moved < 6 && ptrs.size === 0) {
        const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-pt]');
        if (t && this.onPointTap) this.onPointTap(+t.dataset.pt);
      }
    };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.25 : 0.8); }, { passive: false });
    svg.addEventListener('dblclick', (e) => this.zoomAt(e.offsetX, e.offsetY, 2));
    this.el.querySelector('.mapctl').addEventListener('click', (e) => {
      const z = e.target.closest('[data-z]')?.dataset.z; if (z == null) return;
      if (z === '0') return this.fitAll(true);
      const [cx, cy] = this.center(); this.centerOn(cx, cy, this.clampK(this.k * (z === '1' ? 2 : 0.5)), true);
    });
  }

  zoomAt(sx, sy, f) {
    const k = this.clampK(this.k * f), wx = (sx - this.tx) / this.k, wy = (sy - this.ty) / this.k;
    this.k = k; this.tx = sx - wx * k; this.ty = sy - wy * k; this.apply();
  }

  destroy() { this.ro?.disconnect(); cancelAnimationFrame(this.anim); }
}
