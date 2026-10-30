// "Request a colour" validation (T026), shared by the shop Worker (src/app.js) and the local dev server
// (brand/launch/dev-server.mjs). Pure: no storage, no network.
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export const FINISHES = ['Matte', 'Basic (satin)', 'Silk / metallic', 'Wood-look', 'Marble / speckled', 'Gradient', 'Not sure'];
export const PARTS = ['lid', 'body', 'both'];
export const PHOTO_MAX = 750 * 1024;          // bytes after the browser's downscale (≤1024 px JPEG)
export const MIN_FILL_MS = 3000;              // faster than this is a bot
export const RATE = { max: 5, windowS: 3600 }; // per IP per hour

const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const MAGIC = { jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] };

function b64bytes(b64) {
  if (typeof atob === 'function') { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

// -> { ok: true, rec, photo? } | { ok: true, spam: true } | { ok: false, error }
export function validateColour(d, now = new Date(), id = crypto.randomUUID().replace(/-/g, '').slice(0, 24)) {
  if (!d || typeof d !== 'object') return { ok: false, error: 'bad request' };
  if (clean(d.website, 200)) return { ok: true, spam: true };                       // honeypot filled
  if (!(Number(d.t) >= MIN_FILL_MS)) return { ok: true, spam: true };               // filled too fast / no timer
  const email = clean(d.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: 'email' };
  const colour = clean(d.colour, 60);
  const hex = /^#[0-9a-f]{6}$/i.test(d.hex || '') ? d.hex.toLowerCase() : null;
  const note = clean(d.note, 500);
  if (!colour && !hex && !note) return { ok: false, error: 'colour' };
  const finish = FINISHES.includes(d.finish) ? d.finish : 'Not sure';
  const part = PARTS.includes(d.part) ? d.part : 'both';
  let photo = null;
  if (d.photo) {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(d.photo));
    if (!m) return { ok: false, error: 'photo type' };
    if (m[2].length * 0.75 > PHOTO_MAX) return { ok: false, error: 'photo size' };
    const bytes = b64bytes(m[2]);
    if (!MAGIC[m[1]].every((b, i) => bytes[i] === b)) return { ok: false, error: 'photo type' };
    photo = { type: m[1], b64: m[2], bytes };
  }
  const rec = { id, at: now.toISOString(), colour: colour || null, hex, finish, part, note: note || null, email,
                photo: photo ? `${id}.${photo.type === 'jpeg' ? 'jpg' : photo.type}` : null, page: clean(d.page, 120) };
  return { ok: true, rec, photo };
}

export const validate = validateColour;   // name used by the dev server
