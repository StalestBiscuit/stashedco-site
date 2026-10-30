import { json, text, HttpError, readJson, verifyTurnstile, overLimit, securityEvent, edgeLimit, clientIp, log, ipHash, nowIso, randomId,
         randomToken, sha256Hex, timingSafeEqual, orderRef, EMAIL, clean } from './lib.js';
import { quote } from './pricing.js';
import { validateColour } from './colour.js';
import { provider } from '../providers/index.js';
import catalogue from '../catalogue.js';

const KB = 1024;
const CONSENT_TEXTS = { 'launch-v1': 'We keep your email only to tell you when ordering opens. Nothing is sent automatically.' };

export async function handle(request, env, ctx, deps = {}) {
  const t0 = Date.now(), url = new URL(request.url), route = url.pathname.replace(/\/[^/]*\d[^/]*$/, '/:id');
  let res;
  try { res = await dispatch(request, env, ctx, url, deps); }
  catch (e) {
    if (e instanceof HttpError) res = json({ ok: false, error: e.code }, e.status);
    else { log({ route, level: 'error', err: String(e?.message || e).slice(0, 120) }); res = json({ ok: false, error: 'server' }, 500); }
  }
  log({ route, method: request.method, status: res.status, ms: Date.now() - t0 });
  return res;
}

async function dispatch(req, env, ctx, url, deps) {
  const p = url.pathname, m = req.method;

  if (!p.startsWith('/api/webhook/')) await edgeLimit(env, `${clientIp(req)}:${p.split('/')[2] || ''}`);
  if (p === '/api/checkout') return checkout(req, env, deps);
  if (p === '/api/order-status' && m === 'GET') return orderStatus(req, env, url);
  if (p.startsWith('/api/webhook/')) return webhook(req, env, ctx, p.slice('/api/webhook/'.length));
  if (p === '/api/join') return join(req, env, deps);
  if (p === '/api/contact') return contact(req, env, deps);
  if (p === '/api/colour') return colour(req, env, deps);
  if (p.startsWith('/api/admin/')) return admin(req, env, url);
  throw new HttpError(404, 'not_found');
}

async function publicWrite(req, env, deps, { maxBytes, action, limit }) {
  const d = await readJson(req, env, maxBytes);
  await verifyTurnstile(env, req, d.turnstile, action, deps.fetch);
  const ipH = await ipHash(env, req);
  if (await overLimit(env.DB, `ip:${ipH}:${action}`, limit.max, limit.windowS)) throw new HttpError(429, 'slow_down');
  return { d, ipH };
}

async function checkout(req, env, deps) {
  if (env.CHECKOUT_OPEN !== 'true') throw new HttpError(503, 'checkout_closed');
  const { d, ipH } = await publicWrite(req, env, deps, { maxBytes: 16 * KB, action: 'checkout', limit: { max: 20, windowS: 3600 } });
  const codes = JSON.parse(env.DISCOUNT_CODES || '{}');
  let q;
  try { q = quote(catalogue, d.items, d.code, codes); }
  catch (e) { if (e.badCodeConfig) await securityEvent(env, 'bad_code_config', { ipH }); throw e; }
  const email = d.email ? clean(d.email, 254).toLowerCase() : null;
  if (email && !EMAIL.test(email)) throw new HttpError(400, 'email');
  const { adapter } = provider(env);
  const promoId = q.code ? (q.promoId || await adapter.promotionCodeId(env, q.code, deps.fetch)) : null;
  if (q.code && !promoId) throw new HttpError(400, 'code');
  const ref = orderRef(), token = randomToken(16), tokenHash = await sha256Hex(token), intentId = randomId();
  const origin = new URL(req.url).origin;
  const s = await adapter.createCheckout(env, {
    lines: q.providerLines, shipping: q.shipping, promoId, email, ref, statusTokenId: intentId, codeOffCents: q.codeOff,
    successUrl: `${origin}/order/thanks.html?t=${token}`, cancelUrl: `${origin}/index.html#bag`, idempotencyKey: intentId,
  }, deps.fetch);
  if (s.amountTotal !== q.total || s.currency !== 'AUD') {
    await adapter.expireCheckout(env, s.sessionId, deps.fetch).catch(() => {});
    await securityEvent(env, 'quote_mismatch', { detail: `ours=${q.total} provider=${s.amountTotal} ${s.currency}`, ipH });
    throw new HttpError(409, 'price_changed');
  }
  await env.DB.prepare(`INSERT INTO checkout_intents (id, provider, provider_session_id, ref, status_token_sha256, email, items_json,
      subtotal_cents, multi_off_cents, code, code_off_cents, shipping_cents, quoted_total_cents, marketing_opt_in, discount_won, catalogue_version, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(intentId, adapter.name, s.sessionId, ref, tokenHash, email, JSON.stringify(q.lines),
      q.subtotal, q.multiOff, q.code, q.codeOff, q.shipping.cents, s.amountTotal, 0,
      q.codeOff ? 'code' : q.multiOff ? 'multibuy' : null, q.version, nowIso()).run();
  return json({ ok: true, url: s.url });
}

async function orderStatus(req, env, url) {

  const t = req.headers.get('x-status-token') || url.searchParams.get('t') || '';
  const ipH = await ipHash(env, req);
  const miss = async () => {
    if (await overLimit(env.DB, `ip:${ipH}:status-miss`, 30, 3600)) throw new HttpError(429, 'slow_down');
    throw new HttpError(404, 'not_found');
  };
  const blocked = await env.DB.prepare('SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?')
    .bind(`ip:${ipH}:status-miss`, Math.floor(Date.now() / 3600000) * 3600).first();
  if ((blocked?.count || 0) >= 30) throw new HttpError(429, 'slow_down');
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(t)) return miss();
  const h = await sha256Hex(t);
  const o = await env.DB.prepare('SELECT status, ref FROM orders WHERE status_token_sha256 = ?').bind(h).first();
  if (o) return json({ ok: true, status: o.status === 'flagged' ? 'paid' : o.status, ref: o.ref });
  const i = await env.DB.prepare('SELECT ref FROM checkout_intents WHERE status_token_sha256 = ?').bind(h).first();
  if (i) return json({ ok: true, status: 'confirming' });
  return miss();
}

async function webhook(req, env, ctx, name) {
  if (req.method !== 'POST') throw new HttpError(405, 'post_only');
  let prov; try { prov = provider(env); } catch { throw new HttpError(404, 'not_found'); }
  if (name !== prov.adapter.name) throw new HttpError(404, 'not_found');
  const raw = await req.text();
  if (raw.length > 512 * KB) throw new HttpError(413, 'too_large');
  let ev;
  try { ev = await prov.adapter.verifyWebhook(raw, req.headers, prov.webhookSecret); prov.adapter.checkMode(env, ev); }
  catch (e) {
    await securityEvent(env, 'webhook_rejected', { detail: String(e.message).slice(0, 60), ipH: await ipHash(env, req) }).catch(() => {});
    throw new HttpError(400, 'signature');
  }
  const n = prov.adapter.parseEvent(ev), now = nowIso();
  const evRow = env.DB.prepare('INSERT INTO webhook_events (event_id, type, received_at) VALUES (?,?,?)').bind(ev.id, ev.type, now);
  const stmts = [evRow];
  let alert = null;

  if (n.type === 'paid') {
    const s = await prov.adapter.fetchSession(env, n.sessionId);
    const intent = await env.DB.prepare('SELECT * FROM checkout_intents WHERE provider_session_id = ?').bind(n.sessionId).first();
    let status = 'paid', reason = null;
    if (!intent) { status = 'flagged'; reason = 'no_intent'; }
    else if (!s.paid) { status = 'flagged'; reason = 'not_paid'; }
    else if (s.amountCents !== intent.quoted_total_cents || s.currency !== 'AUD') { status = 'flagged'; reason = 'amount_mismatch'; }
    const orderId = randomId();
    stmts.push(env.DB.prepare(`INSERT INTO orders (id, ref, status_token_sha256, provider, provider_session_id, provider_payment_id, status,
        flag_reason, email, ship_name, ship_address_json, subtotal_cents, multi_off_cents, code, code_off_cents, shipping_cents, total_cents,
        paid_cents, currency, marketing_opt_in, catalogue_version, created_at, paid_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(orderId, intent?.ref || orderRef(), intent?.status_token_sha256 || await sha256Hex(randomToken()),
        prov.adapter.name, n.sessionId, s.paymentId, status, reason, s.email || intent?.email || null, s.shipping?.name || null,
        s.shipping?.address ? JSON.stringify(s.shipping.address) : null, intent?.subtotal_cents ?? null, intent?.multi_off_cents ?? null,
        intent?.code ?? null, intent?.code_off_cents ?? null, intent?.shipping_cents ?? null, intent?.quoted_total_cents ?? null,
        s.amountCents, s.currency || 'AUD', intent?.marketing_opt_in ?? 0, intent?.catalogue_version ?? null, now, now, now));
    JSON.parse(intent?.items_json || '[]').forEach((l, i) => stmts.push(env.DB.prepare(
      'INSERT INTO order_items (order_id, line, product, tier, options_json, label, unit_cents, qty) VALUES (?,?,?,?,?,?,?,?)')
      .bind(orderId, i + 1, l.product, l.tier, JSON.stringify(l.options), l.label, l.unitCents, l.qty)));
    alert = status === 'paid' ? { type: 'new_order' } : { type: 'order_flagged', reason };
  } else if (['refunded', 'disputed', 'dispute_closed'].includes(n.type)) {

    const o = n.paymentId && await env.DB.prepare('SELECT id, status, flag_reason, paid_cents FROM orders WHERE provider_payment_id = ?').bind(n.paymentId).first();
    if (!o) { log({ route: 'webhook', level: 'warn', note: 'order_not_yet_recorded', type: n.type }); return json({ ok: false, error: 'retry' }, 500); }
    let upd;

    if (n.type === 'refunded') upd = env.DB.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?')
      .bind(Number(n.refundedCents) >= Number(o.paid_cents) ? 'refunded' : 'partially_refunded', now, o.id);
    else if (n.type === 'disputed')

      upd = env.DB.prepare("UPDATE orders SET status = 'disputed', flag_reason = ?, updated_at = ? WHERE id = ?")
        .bind(o.status === 'disputed' ? o.flag_reason : `prev:${o.status}|${o.flag_reason || ''}`, now, o.id);
    else {
      const won = ['won', 'warning_closed'].includes(n.outcome);
      const m = /^prev:([a-z_]+)\|(.*)$/.exec(o.flag_reason || '');
      const back = m ? m[1] : 'paid', reason = m && m[2] ? m[2] : null;
      upd = env.DB.prepare('UPDATE orders SET status = ?, flag_reason = ?, updated_at = ? WHERE id = ?')
        .bind(won ? back : 'refunded', won ? reason : null, now, o.id);
    }
    stmts.push(upd);
    alert = { type: n.type, outcome: n.outcome || null };
  }

  try { await env.DB.batch(stmts); }
  catch (e) {
    if (/UNIQUE constraint failed: (webhook_events\.event_id|orders\.provider_session_id)/.test(String(e.message))) return json({ ok: true, duplicate: true });
    throw e;
  }
  if (alert && env.ALERT) ctx?.waitUntil?.(Promise.resolve(env.ALERT(alert)).catch(() => {}));
  return json({ ok: true });
}

async function join(req, env, deps) {
  const { d, ipH } = await publicWrite(req, env, deps, { maxBytes: 16 * KB, action: 'join', limit: { max: 10, windowS: 3600 } });
  const email = clean(d.email, 254).toLowerCase();
  if (!EMAIL.test(email)) throw new HttpError(400, 'email');
  const version = Object.hasOwn(CONSENT_TEXTS, d.consent_version) ? d.consent_version : null;
  if (!version) throw new HttpError(400, 'consent_version');
  await env.DB.prepare(`INSERT INTO list_signups (id, email, kind, consent_text_version, source_page, ip_hash, created_at)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT (email, kind) DO NOTHING`).bind(randomId(), email, 'launch-notice', version, clean(d.page, 120), ipH, nowIso()).run();
  return json({ ok: true });
}

async function contact(req, env, deps) {
  const { d, ipH } = await publicWrite(req, env, deps, { maxBytes: 16 * KB, action: 'contact', limit: { max: 5, windowS: 3600 } });
  const email = clean(d.email, 254).toLowerCase(), message = String(d.message ?? '').replace(/\u0000/g, '').trim().slice(0, 2000);
  if (!EMAIL.test(email)) throw new HttpError(400, 'email');
  if (!message) throw new HttpError(400, 'message');
  await env.DB.prepare('INSERT INTO contact_messages (id, email, message, page, ip_hash, created_at) VALUES (?,?,?,?,?,?)')
    .bind(randomId(), email, message, clean(d.page, 120), ipH, nowIso()).run();
  return json({ ok: true });
}

async function colour(req, env, deps) {
  const { d, ipH } = await publicWrite(req, env, deps, { maxBytes: 1024 * KB, action: 'colour', limit: { max: 5, windowS: 3600 } });
  const v = validateColour(d);
  if (!v.ok) throw new HttpError(400, v.error);
  if (v.spam) return json({ ok: true });
  const r = v.rec;

  await env.DB.prepare(`INSERT INTO colour_requests (id, colour, hex, finish, part, note, email, photo_key, page, ip_hash, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(r.id, r.colour, r.hex, r.finish, r.part, r.note, r.email,
      v.photo ? `colour-photo:${r.id}` : null, r.page, ipH, r.at).run();
  if (v.photo) await env.PHOTOS.put(`colour-photo:${r.id}`, v.photo.b64, { metadata: { type: v.photo.type } });
  return json({ ok: true });
}

async function adminAuth(req, env, need) {
  const ipH = await ipHash(env, req);
  const blocked = await env.DB.prepare('SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?')
    .bind(`ip:${ipH}:admin-fail`, Math.floor(Date.now() / 3600000) * 3600).first();
  if ((blocked?.count || 0) >= 10) throw new HttpError(429, 'slow_down');
  const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const h = tok ? await sha256Hex(tok) : '';
  const isWrite = timingSafeEqual(h, env.ADMIN_WRITE_TOKEN_SHA256 || 'x'), isRead = timingSafeEqual(h, env.ADMIN_READ_TOKEN_SHA256 || 'x');
  if (need === 'write' ? isWrite : isRead || isWrite) return;
  await overLimit(env.DB, `ip:${ipH}:admin-fail`, 10, 3600);
  await securityEvent(env, 'admin_auth_failed', { detail: need, ipH });
  throw new HttpError(401, 'unauthorized');
}

const SHIPPABLE = ['paid', 'printing', 'packed'];
const NEXT = { paid: ['printing', 'packed'], printing: ['packed'], packed: ['shipped'], shipped: ['delivered'], flagged: ['paid'] };

async function admin(req, env, url) {
  const p = url.pathname, m = req.method;
  if (m === 'GET' && (p === '/api/admin/orders' || p === '/api/admin/orders.csv')) {
    await adminAuth(req, env, 'read');
    const { results: orders } = await env.DB.prepare(
      `SELECT id, ref, status, flag_reason, email, ship_name, ship_address_json, total_cents, paid_cents, tracking_carrier, tracking_no,
              created_at, shipped_at FROM orders ORDER BY created_at DESC LIMIT 500`).all();
    const { results: items } = await env.DB.prepare('SELECT order_id, line, tier, options_json, label, qty FROM order_items').all();
    if (p.endsWith('.csv')) return text(auspostCsv(orders.filter(o => SHIPPABLE.includes(o.status))), 'text/csv; charset=utf-8', 200,
      { 'content-disposition': 'attachment; filename="stashed-orders-auspost.csv"' });
    const byOrder = items.reduce((a, it) => ((a[it.order_id] ||= []).push(it), a), {});
    return json({ ok: true, orders: orders.map(o => ({ ...o, items: byOrder[o.id] || [] })) });
  }
  const mm = p.match(/^\/api\/admin\/orders\/([a-f0-9]{24})\/(status|ship)$/);
  if (mm && m === 'POST') {
    await adminAuth(req, env, 'write');
    const d = await readJson(req, env, 4 * KB, { requireOrigin: false });
    const o = await env.DB.prepare('SELECT status FROM orders WHERE id = ?').bind(mm[1]).first();
    if (!o) throw new HttpError(404, 'not_found');
    const now = nowIso();
    if (mm[2] === 'status') {
      if (!(NEXT[o.status] || []).includes(d.status)) throw new HttpError(409, 'bad_transition');
      await env.DB.prepare('UPDATE orders SET status = ?, flag_reason = NULL, updated_at = ? WHERE id = ?').bind(d.status, now, mm[1]).run();
    } else {
      if (!SHIPPABLE.includes(o.status)) throw new HttpError(409, 'bad_transition');
      const carrier = ['auspost', 'sendle'].includes(d.carrier) ? d.carrier : null, no = clean(d.tracking, 40);
      if (!carrier || !/^[A-Za-z0-9 -]{6,40}$/.test(no)) throw new HttpError(400, 'tracking');
      await env.DB.prepare('UPDATE orders SET status = ?, tracking_carrier = ?, tracking_no = ?, shipped_at = ?, updated_at = ? WHERE id = ?')
        .bind('shipped', carrier, no, now, now, mm[1]).run();
    }
    return json({ ok: true });
  }
  throw new HttpError(404, 'not_found');
}

const csvCell = v => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : `"${s.replace(/"/g, '""')}"`; };
export function auspostCsv(orders) {
  const head = ['Reference', 'Recipient name', 'Address line 1', 'Address line 2', 'Suburb', 'State', 'Postcode', 'Country', 'Email', 'Weight (kg)', 'Service'];
  const rows = orders.map(o => {
    const a = JSON.parse(o.ship_address_json || '{}');
    return [o.ref, o.ship_name, a.line1, a.line2, a.city, a.state, a.postal_code, a.country, o.email, '0.25', 'Parcel Post'];
  });
  return [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
