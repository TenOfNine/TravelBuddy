// Sonnenstand lokal berechnen (Standard-Formeln der Sonnenposition, Genauigkeit ca. ±1–2 Min.).
// Funktioniert offline und für beliebige Daten – auch Wochen vor der Reise.

const RAD = Math.PI / 180, DAY = 864e5, J1970 = 2440588, J2000 = 2451545, J0 = 0.0009;
const E = RAD * 23.4397;

const toDays = (d) => d.valueOf() / DAY - 0.5 + J1970 - J2000;
const fromJ = (j) => new Date((j + 0.5 - J1970) * DAY);
const meanAnomaly = (d) => RAD * (357.5291 + 0.98560028 * d);
const eclLong = (M) => M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI;
const decl = (L) => Math.asin(Math.sin(E) * Math.sin(L));
const transit = (ds, M, L) => J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);

// Höhenwinkel: Auf-/Untergang -0,833°, bürgerliche Dämmerung -6°, nautische -12°
export const ANGLES = { sun: -0.833, civil: -6, nautical: -12 };

/**
 * @param {string} ymd  Datum 'YYYY-MM-DD' (Ortsdatum)
 * @returns {{rise,set,civilDawn,civilDusk,nautDawn,nautDusk,noon,polar:'day'|'night'|null,dayMs}}
 */
export function sunTimes(ymd, lat, lon) {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  const lw = -lon * RAD, phi = lat * RAD;
  const n = Math.round(toDays(date) - J0 - lw / (2 * Math.PI));
  const ds = J0 + lw / (2 * Math.PI) + n;
  const M = meanAnomaly(ds), L = eclLong(M), dec = decl(L);
  const Jnoon = transit(ds, M, L);

  const pair = (h) => {
    const c = (Math.sin(h * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (c < -1 || c > 1) return [null, null, c < -1 ? 'day' : 'night'];
    const w = Math.acos(c);
    const Jset = transit(J0 + (w + lw) / (2 * Math.PI) + n, M, L);
    return [fromJ(Jnoon - (Jset - Jnoon)), fromJ(Jset), null];
  };
  const [rise, set, polar] = pair(ANGLES.sun);
  const [civilDawn, civilDusk] = pair(ANGLES.civil);
  const [nautDawn, nautDusk] = pair(ANGLES.nautical);
  const dayMs = polar === 'day' ? DAY : polar === 'night' ? 0 : set - rise;
  return { rise, set, civilDawn, civilDusk, nautDawn, nautDusk, noon: fromJ(Jnoon), polar, dayMs };
}
