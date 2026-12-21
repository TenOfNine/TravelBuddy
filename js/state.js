// Gespeicherte Reisen (nur lokal auf dem Gerät).
// tb.trips          { [id]: config ohne Packliste/Notizen }
// tb.state.<id>     { packing: [...], notes: '' }
// tb.active         id der aktiven Reise
import { store } from './util.js';
import { normalize } from './model.js';

const K_TRIPS = 'tb.trips', K_ACTIVE = 'tb.active';
const K_STATE = (id) => `tb.state.${id}`;

export const trips = {
  all() { return store.get(K_TRIPS, {}); },
  list() {
    return Object.values(this.all()).sort((a, b) => String(a.trip.start || '').localeCompare(String(b.trip.start || '')));
  },
  get(id) { const c = this.all()[id]; return c ? normalize(c) : null; },
  activeId() {
    const all = this.all(), id = store.get(K_ACTIVE, null);
    return all[id] ? id : Object.keys(all)[0] || null;
  },
  active() { const id = this.activeId(); return id ? this.get(id) : null; },
  setActive(id) { store.set(K_ACTIVE, id); },

  /** Speichert die Config. Packliste/Notizen landen getrennt im Gerätezustand. */
  save(cfg) {
    const all = this.all();
    const { packing, notes, ...rest } = cfg;
    all[cfg.trip.id] = rest;
    if (!store.set(K_TRIPS, all)) throw new Error('Speichern fehlgeschlagen (Speicher voll oder gesperrt).');
  },
  remove(id) {
    const all = this.all(); delete all[id];
    store.set(K_TRIPS, all); store.del(K_STATE(id));
    if (store.get(K_ACTIVE) === id) store.del(K_ACTIVE);
  },
  uniqueId(id) {
    const all = this.all(); let n = 2, out = id;
    while (all[out]) out = `${id}-${n++}`;
    return out;
  },

  state(id) { return store.get(K_STATE(id), { packing: [], notes: '' }); },
  setState(id, s) { store.set(K_STATE(id), s); },

  /** Komplette Config zum Export, optional mit Packliste und Notizen. */
  exportable(id, withPersonal = true) {
    const c = structuredClone(this.all()[id]);
    if (!c) return null;
    if (withPersonal) { const s = this.state(id); c.packing = s.packing; c.notes = s.notes; }
    return c;
  }
};
