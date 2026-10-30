import { HttpError, clean } from './lib.js';

const ID = /^[a-z0-9-]{1,40}$/;

const own = (map, k) => (typeof k === 'string' && Object.hasOwn(map, k) ? map[k] : undefined);

const checkQty = (cat, qty) => {
  if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > cat.limits.maxQtyPerLine) throw new HttpError(400, 'qty');
  return qty;
};

const colour = (cat, id) => {
  const c = typeof id === 'string' && ID.test(id) ? own(cat.filaments, id) : undefined;
  if (!c) throw new HttpError(400, 'option');
  if (!c.inStock) throw new HttpError(400, 'out_of_stock');
  return c;
};

function validCode(c) {
  if (!c || typeof c !== 'object') return false;
  if (c.type === 'percent') return typeof c.value === 'number' && c.value > 0 && c.value <= 100;
  if (c.type === 'amount') return typeof c.value === 'number' && c.value > 0 && Number.isFinite(c.value);
  return false;
}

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
    const f = own(cat.finishes, o.finish);
    if (!f.inStock) throw new HttpError(400, 'out_of_stock');
    if (f.colourable) {

      const body = o.body === undefined && f.preset ? f.preset.body : o.body, lid = o.lid === undefined && f.preset ? f.preset.lid : o.lid;
      const [B, L] = [colour(cat, body), colour(cat, lid)];
      options = { finish: o.finish, body, lid };
      label = `${f.name} · ${B.name} body · ${L.name} lid`;
    } else { options = { finish: o.finish }; label = f.name; }
  } else if (it.tier === 'gradient') {

    if (!ID.test(o.gradient || '') || !own(cat.gradients || {}, o.gradient)) throw new HttpError(400, 'option');
    const g = own(cat.gradients, o.gradient);
    if (!g.inStock) throw new HttpError(400, 'out_of_stock');
    const tex = o.texture ?? 'smooth';
    if (tex !== 'smooth') {
      const t = ID.test(tex) ? own(cat.finishes, tex) : undefined;
      if (!t || !t.colourable) throw new HttpError(400, 'option');
      if (!t.inStock) throw new HttpError(400, 'out_of_stock');
    }
    options = { gradient: o.gradient, texture: tex };
    label = tex === 'smooth' ? g.name : `${g.name} · ${own(cat.finishes, tex).name}`;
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
  let multiOff = subtotal - providerLines.reduce((s, l) => s + l.unitCents * l.qty, 0);

  let codeOff = 0, promo = null, codeNorm = null, codeIgnored = false;
  if (code !== undefined && code !== null && code !== '') {
    if (typeof code !== 'string') throw new HttpError(400, 'code');
    codeNorm = clean(code, 40).toUpperCase();
    const c = own(codes, codeNorm);
    if (!c) throw new HttpError(400, 'code');
    if (!validCode(c)) { const e = new HttpError(400, 'code'); e.badCodeConfig = true; throw e; }
    const caseAndAddonSub = subtotal;
    const off = c.type === 'percent' ? Math.round(caseAndAddonSub * c.value / 100) : Math.round(c.value * 100);
    const candidate = Math.min(Math.max(off, 0), caseAndAddonSub);
    if (candidate > multiOff) {
      providerLines.forEach((l, i) => { l.unitCents = lines[i].unitCents; l.description = lines[i].label; });
      multiOff = 0; codeOff = candidate; promo = c.promoId || null;
    } else { codeIgnored = true; codeNorm = null; }
  }
  const goods = subtotal - multiOff - codeOff;
  const s = cat.shipping;
  const shipping = nCases === 0 ? { cents: s.sealsOnlyCents, label: s.letterLabel }
    : goods >= s.freeFromCents ? { cents: 0, label: s.freeLabel } : { cents: s.flatCents, label: s.label };
  return { lines, providerLines, subtotal, multiOff, pct: multiOff ? pct : 0, code: codeNorm, codeOff, codeIgnored, promoId: promo, shipping,
           total: goods + shipping.cents, version: cat.version };
}
