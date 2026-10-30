// Server-side pricing (SEC-PAY-3, finding F5). The browser sends only product/tier/options/qty and a code string;
// everything with a number in it is decided here from the bundled catalogue. Unknown options or out-of-stock → 400.
import { HttpError, clean } from './lib.js';

const ID = /^[a-z0-9-]{1,40}$/;
// Own-property lookups only: 'constructor', 'toString' etc. must never resolve through the prototype (security M1).
const own = (map, k) => (typeof k === 'string' && Object.hasOwn(map, k) ? map[k] : undefined);

function validateItem(cat, it) {
  if (!it || typeof it !== 'object') throw new HttpError(400, 'item');
  if (it.product !== cat.product.id) throw new HttpError(400, 'product');
  const tier = own(cat.tiers, it.tier);
  if (!tier || !Number.isInteger(tier.cents) || tier.cents <= 0) throw new HttpError(400, 'tier');
  const qty = it.qty;   // a real number only: true, '1' and [1] don't count (security L2)
  if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > cat.limits.maxQtyPerLine) throw new HttpError(400, 'qty');
  const o = it.options || {};
  let options, label;
  if (it.tier === 'solid') {
    for (const k of ['lid', 'body']) {
      if (!ID.test(o[k] || '') || !own(cat.filaments, o[k])) throw new HttpError(400, 'option');
      if (!own(cat.filaments, o[k]).inStock) throw new HttpError(400, 'out_of_stock');
    }
    options = { lid: o.lid, body: o.body };
    const L = cat.filaments[o.lid].name, B = cat.filaments[o.body].name;
    label = o.lid === o.body ? `${L}, lid and body` : `${L} lid · ${B} body`;
  } else if (it.tier === 'textured') {
    if (!ID.test(o.finish || '') || !own(cat.finishes, o.finish)) throw new HttpError(400, 'option');
    if (!own(cat.finishes, o.finish).inStock) throw new HttpError(400, 'out_of_stock');
    options = { finish: o.finish }; label = cat.finishes[o.finish].name;
  } else if (it.tier === 'custom') {
    if (!ID.test(o.idea || '') || !own(cat.ideas, o.idea)) throw new HttpError(400, 'option');
    const brief = clean(o.brief, cat.limits.briefMax);
    if (!brief) throw new HttpError(400, 'brief');
    options = { idea: o.idea, brief }; label = `${cat.ideas[o.idea].name} (proof before print)`;
  } else throw new HttpError(400, 'tier');
  return { product: it.product, tier: it.tier, options, label, unitCents: tier.cents, qty };
}

/**
 * codes: { CODE: { type: 'percent'|'amount', value, promoId } } from a Workers secret (never in public config).
 * Returns the priced quote. Provider lines carry the pair offer baked into unit prices (exact, no coupon maths);
 * a code is applied as the provider's promotion code, and the checkout route compares the provider's total to ours.
 */
export function quote(cat, items, code, codes = {}) {
  if (!Array.isArray(items) || !items.length || items.length > cat.limits.maxLines) throw new HttpError(400, 'items');
  const lines = items.map(it => validateItem(cat, it));
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  if (totalQty > cat.limits.maxQtyPerOrder) throw new HttpError(400, 'qty');

  // pair offer: the first case full price, every further case offEachExtraCents less (the cheapest tiers discounted
  // last, so the full-price case is the cheapest one: the customer always gets the documented A$5 per extra case)
  const units = lines.flatMap((l, i) => Array.from({ length: l.qty }, () => ({ i, cents: l.unitCents })));
  const off = cat.pair.active ? cat.pair.offEachExtraCents : 0;
  const fullIdx = off ? units.reduce((m, u, k) => (u.cents < units[m].cents ? k : m), 0) : -1;
  const providerLines = [];
  lines.forEach((l, i) => {
    const mine = units.map((u, k) => ({ ...u, k })).filter(u => u.i === i);
    const full = mine.filter(u => u.k === fullIdx).length, disc = mine.length - full;
    const name = `${cat.product.name} · ${cat.tiers[l.tier].name}`;
    if (full) providerLines.push({ name, description: l.label, unitCents: l.unitCents, qty: full });
    if (disc) providerLines.push({ name, description: off ? `${l.label} (pair offer)` : l.label, unitCents: l.unitCents - off, qty: disc });
  });
  const subtotal = lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
  const pairOff = off ? off * (totalQty - 1) : 0;

  let codeOff = 0, promo = null, codeNorm = null;
  if (code) {
    codeNorm = clean(code, 40).toUpperCase();
    const c = own(codes, codeNorm);
    if (!c) throw new HttpError(400, 'code');
    const base = subtotal - pairOff;
    codeOff = c.type === 'percent' ? Math.round(base * c.value / 100) : Math.min(Math.round(c.value * 100), base);
    promo = c.promoId || null;
  }
  const goods = subtotal - pairOff - codeOff;
  const s = cat.shipping;
  const shipping = s.freeFromCents != null && goods >= s.freeFromCents ? { cents: 0, label: s.freeLabel } : { cents: s.flatCents, label: s.label };
  return { lines, providerLines, subtotal, pairOff, code: codeNorm, codeOff, promoId: promo, shipping, total: goods + shipping.cents, version: cat.version };
}
