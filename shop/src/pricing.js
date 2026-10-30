import { HttpError, clean } from './lib.js';

const ID = /^[a-z0-9-]{1,40}$/;

const own = (map, k) => (typeof k === 'string' && Object.hasOwn(map, k) ? map[k] : undefined);

const checkQty = (cat, qty) => {
  if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > cat.limits.maxQtyPerLine) throw new HttpError(400, 'qty');
  return qty;
};

function validateItem(cat, it) {
  if (!it || typeof it !== 'object' || Array.isArray(it)) throw new HttpError(400, 'item');

  const addon = own(cat.addons || {}, it.product);
  if (addon) {
    if (!Number.isInteger(addon.cents) || addon.cents <= 0) throw new HttpError(400, 'product');
    if (!addon.inStock) throw new HttpError(400, 'out_of_stock');
    return { product: it.product, kind: 'addon', tier: 'addon', options: {}, label: addon.line, name: addon.name, unitCents: addon.cents, qty: checkQty(cat, it.qty) };
  }
  if (it.product !== cat.product.id) throw new HttpError(400, 'product');
  const tier = own(cat.tiers, it.tier);
  if (!tier || !Number.isInteger(tier.cents) || tier.cents <= 0) throw new HttpError(400, 'tier');
  const qty = checkQty(cat, it.qty);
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
  return { product: it.product, kind: 'case', tier: it.tier, options, label, name: `${cat.product.name} · ${tier.name}`, unitCents: tier.cents, qty };
}

export function multibuyPercent(cat, nCases) {
  if (!cat.multibuy?.active) return 0;
  return cat.multibuy.tiers.reduce((p, t) => (Number.isInteger(t.minCases) && Number.isInteger(t.percentOff) && nCases >= t.minCases ? Math.max(p, t.percentOff) : p), 0);
}

export function quote(cat, items, code, codes = {}) {
  if (!Array.isArray(items) || !items.length || items.length > cat.limits.maxLines) throw new HttpError(400, 'items');
  const lines = items.map(it => validateItem(cat, it));
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  if (totalQty > cat.limits.maxQtyPerOrder) throw new HttpError(400, 'qty');

  const nCases = lines.filter(l => l.kind === 'case').reduce((s, l) => s + l.qty, 0);
  const pct = multibuyPercent(cat, nCases);
  const providerLines = lines.map(l => {
    const off = l.kind === 'case' ? Math.round(l.unitCents * pct / 100) : 0;
    return { name: l.name, description: off ? `${l.label} (mix and match ${pct}% off)` : l.label, unitCents: l.unitCents - off, qty: l.qty };
  });
  const subtotal = lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
  const multiOff = subtotal - providerLines.reduce((s, l) => s + l.unitCents * l.qty, 0);

  let codeOff = 0, promo = null, codeNorm = null;
  if (code) {
    if (typeof code !== 'string') throw new HttpError(400, 'code');
    codeNorm = clean(code, 40).toUpperCase();
    const c = own(codes, codeNorm);
    if (!c) throw new HttpError(400, 'code');
    const base = subtotal - multiOff;
    codeOff = c.type === 'percent' ? Math.round(base * c.value / 100) : Math.min(Math.round(c.value * 100), base);
    promo = c.promoId || null;
  }
  const goods = subtotal - multiOff - codeOff;
  const s = cat.shipping;
  const shipping = nCases === 0 ? { cents: s.sealsOnlyCents, label: s.letterLabel }
    : goods >= s.freeFromCents ? { cents: 0, label: s.freeLabel } : { cents: s.flatCents, label: s.label };
  return { lines, providerLines, subtotal, multiOff, pct, code: codeNorm, codeOff, promoId: promo, shipping,
           total: goods + shipping.cents, version: cat.version };
}
