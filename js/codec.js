// Config <-> Text. Export als komprimiertes Base64 („TB1:…“) oder lesbares JSON.
// Import erkennt automatisch: TB1-String, reines JSON oder Base64-kodiertes JSON.

const PREFIX = 'TB1:';

const toB64url = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (str) => {
  const s = str.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeConfig(cfg) {
  const json = new TextEncoder().encode(JSON.stringify(cfg));
  if (typeof CompressionStream === 'undefined') return PREFIX.replace('1', '0') + toB64url(json); // Fallback ohne Kompression
  return PREFIX + toB64url(await pipe(json, new CompressionStream('deflate-raw')));
}

export async function decodeConfig(text) {
  try { return await decodeRaw(text); } catch (e) {
    if (e?.message === 'Kein Inhalt eingefügt.') throw e;
    throw new Error('Weder gültiger Code (TB1:…) noch gültiges JSON. Wurde alles vollständig kopiert?');
  }
}

async function decodeRaw(text) {
  const t = String(text || '').trim();
  if (!t) throw new Error('Kein Inhalt eingefügt.');
  if (t.startsWith('{')) return JSON.parse(t);
  if (t.startsWith(PREFIX)) {
    const raw = await pipe(fromB64(t.slice(PREFIX.length)), new DecompressionStream('deflate-raw'));
    return JSON.parse(new TextDecoder().decode(raw));
  }
  if (t.startsWith('TB0:')) return JSON.parse(new TextDecoder().decode(fromB64(t.slice(4))));
  // Letzter Versuch: Base64 von reinem JSON
  return JSON.parse(new TextDecoder().decode(fromB64(t)));
}
