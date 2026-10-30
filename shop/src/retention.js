// Daily retention clean-up (SEC-DATA-1; periods from SEC §5). Runs from the cron Worker (worker/cron.js), because
// Pages Functions can't have Cron Triggers. Returns counts deleted per table; logs counts only.
const DAY = 86400000;
const ago = days => new Date(Date.now() - days * DAY).toISOString();

export async function runRetention(env) {
  const out = {};
  const del = async (name, sql, ...args) => { const r = await env.DB.prepare(sql).bind(...args).run(); out[name] = r.meta?.changes ?? 0; };
  // colour photos live in KV: delete those first, for rows about to go
  const { results: old } = await env.DB.prepare('SELECT photo_key FROM colour_requests WHERE created_at < ? AND photo_key IS NOT NULL').bind(ago(365)).all();
  for (const r of old) await env.PHOTOS?.delete(r.photo_key);
  await del('colour_requests', 'DELETE FROM colour_requests WHERE created_at < ?', ago(365));          // 12 months
  await del('contact_messages', 'DELETE FROM contact_messages WHERE created_at < ?', ago(730));        // 2 years
  await del('webhook_events', 'DELETE FROM webhook_events WHERE received_at < ?', ago(90));           // 90 days
  await del('checkout_intents', 'DELETE FROM checkout_intents WHERE created_at < ?', ago(7));             // the order holds its own copy (L3)
  await del('list_signups', "DELETE FROM list_signups WHERE kind = 'launch-notice' AND created_at < ?", ago(730));   // 2 years (L3)
  await del('rate_limits', 'DELETE FROM rate_limits WHERE window_start < ?', Math.floor((Date.now() - 2 * DAY) / 1000));
  await del('security_events', 'DELETE FROM security_events WHERE at < ?', ago(365));
  await del('order_items', 'DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE created_at < ?)', ago(5 * 365 + 2));
  await del('orders', 'DELETE FROM orders WHERE created_at < ?', ago(5 * 365 + 2));                  // 5 years (ATO)
  console.log(JSON.stringify({ t: new Date().toISOString(), job: 'retention', deleted: out }));
  return out;
}
