const API = 'https://api.stripe.com/v1';
export const name = 'stripe';
export const TOLERANCE_S = 300;
export const SESSION_TTL_S = 31 * 60;

export function formEncode(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === 'object' ? formEncode(item, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item))));
    else if (typeof v === 'object') formEncode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function call(env, method, path, params, idempotencyKey, fetchImpl = fetch) {
  const headers = { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'stripe-version': env.STRIPE_API_VERSION || '2024-06-20' };
  let body;
  if (params) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = formEncode(params).toString(); }
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
  const r = await fetchImpl(`${API}${path}`, { method, headers, body });
  let j; try { j = await r.json(); } catch { j = { error: { type: 'non_json_response', code: String(r.status) } }; }
  if (!r.ok || j?.error) {
    const e = new Error(`stripe ${r.status} ${j?.error?.type || ''} ${j?.error?.code || ''}`.trim());
    e.status = r.status; e.stripe = { type: j?.error?.type, code: j?.error?.code, param: j?.error?.param };
    throw e;
  }
  return j;
}

export async function promotionCodeId(env, code, fetchImpl) {
  if (!code) return null;
  const j = await call(env, 'GET', `/promotion_codes?active=true&limit=1&code=${encodeURIComponent(code)}`, null, null, fetchImpl);
  return j.data?.[0]?.id || null;
}

export async function createCheckout(env, { lines, shipping, promoId, email, ref, statusTokenId, successUrl, cancelUrl, idempotencyKey, now = Date.now() }, fetchImpl) {
  if (!lines?.length) throw new Error('no lines');
  const params = {
    mode: 'payment',
    line_items: lines.map(l => ({
      quantity: l.qty,
      price_data: { currency: 'aud', unit_amount: l.unitCents, product_data: { name: l.name, description: l.description || undefined } },
    })),
    shipping_address_collection: { allowed_countries: ['AU'] },
    shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: shipping.label, fixed_amount: { amount: shipping.cents, currency: 'aud' } } }],
    discounts: promoId ? [{ promotion_code: promoId }] : undefined,

    expires_at: Math.floor(now / 1000) + SESSION_TTL_S,
    client_reference_id: ref,
    metadata: { status_token_id: statusTokenId, ref },
    payment_intent_data: { metadata: { ref } },
    customer_email: email || undefined,
    success_url: successUrl,
    cancel_url: cancelUrl,
  };
  const s = await call(env, 'POST', '/checkout/sessions', params, idempotencyKey, fetchImpl);

  return { sessionId: s.id, url: s.url, expiresAt: s.expires_at, amountTotal: s.amount_total, currency: (s.currency || '').toUpperCase() };
}

export async function expireCheckout(env, sessionId, fetchImpl) {
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) throw new Error('bad session id');
  await call(env, 'POST', `/checkout/sessions/${sessionId}/expire`, {}, null, fetchImpl);
}

export function checkMode(env, ev) {
  const liveKey = /^(rk|sk)_live_/.test(env.STRIPE_SECRET_KEY || '');
  if (Boolean(ev?.livemode) !== liveKey) throw new Error('livemode mismatch');
}

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
function timingSafeEqualHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verifyWebhook(rawBody, headers, secret, nowS = Math.floor(Date.now() / 1000)) {
  const h = typeof headers.get === 'function' ? headers.get('stripe-signature') : headers['stripe-signature'];
  if (!h || !secret) throw new Error('signature missing');
  let t = null; const v1 = [];
  for (const part of h.split(',')) {
    const [k, v] = part.split('=', 2).map(x => x?.trim());
    if (k === 't') t = Number(v); else if (k === 'v1' && v) v1.push(v.toLowerCase());
  }
  if (!Number.isInteger(t) || !v1.length) throw new Error('signature malformed');
  if (Math.abs(nowS - t) > TOLERANCE_S) throw new Error('signature stale');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${rawBody}`)));
  if (!v1.some(s => timingSafeEqualHex(s, expected))) throw new Error('signature mismatch');
  return JSON.parse(rawBody);
}

const shipFrom = s => {
  const d = s.collected_information?.shipping_details || s.shipping_details || null;
  return d ? { name: d.name || null, address: d.address || null } : null;
};
const fromSession = s => ({
  sessionId: s.id, paymentId: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id || null,
  amountCents: s.amount_total, currency: (s.currency || '').toUpperCase(), paid: s.payment_status === 'paid',
  email: s.customer_details?.email || s.customer_email || null, shipping: shipFrom(s),
  ref: s.client_reference_id || s.metadata?.ref || null, statusTokenId: s.metadata?.status_token_id || null,
});

export function parseEvent(ev) {
  const o = ev?.data?.object || {};
  const base = { eventId: ev.id, created: ev.created };
  switch (ev.type) {
    case 'checkout.session.completed': return { ...base, type: 'paid', ...fromSession(o) };
    case 'checkout.session.expired': return { ...base, type: 'expired', sessionId: o.id, ref: o.client_reference_id || null };

    case 'charge.refunded': return { ...base, type: 'refunded', paymentId: o.payment_intent || null, refundedCents: o.amount_refunded, currency: (o.currency || '').toUpperCase(), ref: o.metadata?.ref || null };
    case 'charge.dispute.created': return { ...base, type: 'disputed', paymentId: o.payment_intent || null, amountCents: o.amount, reason: o.reason || null };
    case 'charge.dispute.closed': return { ...base, type: 'dispute_closed', paymentId: o.payment_intent || null, outcome: o.status || null };
    default: return { ...base, type: 'other', stripeType: ev.type };
  }
}

export async function fetchSession(env, sessionId, fetchImpl) {
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) throw new Error('bad session id');
  return fromSession(await call(env, 'GET', `/checkout/sessions/${sessionId}`, null, null, fetchImpl));
}
