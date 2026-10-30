// Shared helpers for the shop API: responses + headers, request guards, crypto, Turnstile, D1 rate limits,
// security events and PII-free logging. Requirement IDs refer to security/shop-security-requirements.md.

export const API_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",   // SEC-HDR-2 for API/error responses
};

export class HttpError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
export const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { ...API_HEADERS, ...extra } });
export const text = (body, type, status = 200, extra = {}) => new Response(body, { status, headers: { ...API_HEADERS, 'content-type': type, ...extra } });

export const nowIso = () => new Date().toISOString();
const enc = new TextEncoder();
const b64url = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const randomToken = (bytes = 16) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));   // 128-bit by default
export const randomId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
export async function sha256Hex(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
export async function hmacHex(key, s) {
  if (!key) throw new HttpError(500, 'server_misconfigured');
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
}
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// Human order ref, e.g. STD-7K3QX2 (Crockford-ish alphabet, no 0/O/1/I). For receipts and the Desk only.
export function orderRef() {
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', r = crypto.getRandomValues(new Uint8Array(6));
  return 'STD-' + [...r].map(x => A[x % 32]).join('');   // 256 % 32 == 0, so no modulo bias
}
export const clientIp = req => req.headers.get('cf-connecting-ip') || 'local';
export const ipHash = (env, req) => hmacHex(env.IP_PEPPER, clientIp(req)).then(h => h.slice(0, 32));   // SEC-DATA-2 / F7

// ---- guards for every state-changing call (SEC-AUTH-13, SEC-BOT-4)
export function allowedOrigins(env) { return String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean); }
export async function readJson(req, env, maxBytes, { requireOrigin = true } = {}) {
  if (req.method !== 'POST') throw new HttpError(405, 'post_only');
  if (requireOrigin) {   // browser routes: CSRF via Origin allow-list. Bearer-token admin calls skip it (security L1).
    const origin = req.headers.get('origin');
    if (!origin || !allowedOrigins(env).includes(origin)) throw new HttpError(403, 'origin');
  }
  if (!/^application\/json\b/i.test(req.headers.get('content-type') || '')) throw new HttpError(415, 'json_only');
  const raw = await readCapped(req, maxBytes);
  try { const d = JSON.parse(raw); if (!d || typeof d !== 'object' || Array.isArray(d)) throw 0; return d; }
  catch { throw new HttpError(400, 'bad_json'); }
}

// Reads the body with a running byte count, so a missing or false Content-Length can't make us buffer a huge body (L6).
export async function readCapped(req, maxBytes) {
  if (Number(req.headers.get('content-length') || 0) > maxBytes) throw new HttpError(413, 'too_large');
  if (!req.body) return '';
  const reader = req.body.getReader(), chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > maxBytes) { await reader.cancel().catch(() => {}); throw new HttpError(413, 'too_large'); }
    chunks.push(value);
  }
  const buf = new Uint8Array(n); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.byteLength; }
  return new TextDecoder().decode(buf);
}

// ---- Turnstile, verified server-side before ANY storage write (SEC-BOT-1, finding F4)
export async function verifyTurnstile(env, req, token, action, fetchImpl = fetch) {
  // The test-key bypass must never run in a live configuration (security M4).
  if (env.TURNSTILE_TEST === '1' && (/^(rk|sk)_live_/.test(env.STRIPE_SECRET_KEY || '') || env.CHECKOUT_OPEN === 'true')) {
    throw new HttpError(500, 'server_misconfigured');
  }
  if (!token || typeof token !== 'string' || token.length > 2048) throw new HttpError(403, 'turnstile');
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET || '', response: token, remoteip: clientIp(req) });
  let r;
  try { r = await (await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body })).json(); }
  catch { throw new HttpError(503, 'turnstile_unavailable'); }
  const hosts = allowedOrigins(env).map(o => new URL(o).hostname);
  // Cloudflare's test keys answer with hostname "example.com"; only accepted when TURNSTILE_TEST=1 (local/preview).
  const hostOk = hosts.includes(r.hostname) || (env.TURNSTILE_TEST === '1' && r.hostname === 'example.com');
  const actionOk = r.action === action || (env.TURNSTILE_TEST === '1' && !r.action);
  if (!r.success || !hostOk || !actionOk) throw new HttpError(403, 'turnstile');   // single use: siteverify rejects re-use
}

// ---- D1 fixed-window counters (SEC-AUTH-5, SEC-BOT-3). Returns true when OVER the limit.
export async function overLimit(db, bucket, max, windowS) {
  const win = Math.floor(Date.now() / 1000 / windowS) * windowS;
  const row = await db.prepare(
    'INSERT INTO rate_limits (bucket, window_start, count) VALUES (?1, ?2, 1) ' +
    'ON CONFLICT (bucket, window_start) DO UPDATE SET count = count + 1 RETURNING count').bind(bucket, win).first();
  return (row?.count ?? 1) > max;
}

// At most ONE row per (type, ip hash, minute): a flood of forged requests can't burn the D1 free-tier writes (M2).
export async function securityEvent(env, type, { detail = null, email = null, ipH = null } = {}) {
  const emailHash = email ? (await hmacHex(env.IP_PEPPER, 'email:' + email)).slice(0, 32) : null;
  const id = `${type}:${ipH || '-'}:${Math.floor(Date.now() / 60000)}`;
  await env.DB.prepare('INSERT OR IGNORE INTO security_events (id, type, detail, email_hash, ip_hash, at) VALUES (?,?,?,?,?,?)')
    .bind(id, type, detail ? String(detail).slice(0, 200) : null, emailHash, ipH, nowIso()).run();
}

// Optional pre-D1 limiter: the Workers Rate Limiting binding (no D1 writes at all). Used when the binding exists (M2).
export async function edgeLimit(env, key) {
  if (!env.API_RL?.limit) return;
  const { success } = await env.API_RL.limit({ key });
  if (!success) throw new HttpError(429, 'slow_down');
}

// ---- logging: route, status, timing and codes only. Never bodies, emails, tokens or addresses (SEC-OPS-3).
export function log(entry) { console.log(JSON.stringify({ t: nowIso(), ...entry })); }

export const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
