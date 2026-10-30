(() => {
  const S = window.SITE;
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => [...el.querySelectorAll(q)];
  const money = n => 'A$' + (Math.round(n * 100) / 100).toFixed(n % 1 ? 2 : 0);
  const img = id => `img/fin/${id}.jpg`;
  const tierById = id => S.tiers.find(t => t.id === id);
  const fil = id => S.filaments.find(f => f.id === id);

  const brand = S.brandName || S.productName;
  $$('[data-brand]').forEach(el => (el.textContent = brand));
  if (S.logo) $$('.wordmark[data-brand]').forEach(el => (el.innerHTML = `<img src="${S.logo}" alt="${brand}">`));
  document.title = document.title.replace('{brand}', brand);

  const saleOn = t => S.sale.active && S.sale.tiers.includes(t) && (!S.sale.endsAt || new Date(S.sale.endsAt) > new Date());
  const priceOf = t => { const p = tierById(t).price; return saleOn(t) ? p * (1 - S.sale.percentOff / 100) : p; };

  const ann = $('#announce');
  if (ann) {
    const bits = [];
    if (S.sale.active && S.sale.label) bits.push(S.sale.label);
    if (S.announce) bits.push(S.announce);
    if (S.freeShippingFrom) bits.push(`Free shipping over ${money(S.freeShippingFrom)}`);
    ann.textContent = bits.join('  ·  ');
  }

  const toast = t => { const el = $('#toast'); if (!el) return; el.textContent = t; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2800); };

  let bag = [];
  try { bag = JSON.parse(localStorage.getItem('preview-bag') || '[]'); } catch (e) { bag = []; }
  if (!Array.isArray(bag)) bag = [];
  const addonById = id => (S.addons || []).find(a => a.id === id);
  bag = bag.filter(i => i && typeof i === 'object' && (i.addon ? addonById(i.addon) : tierById(i.tier)));

  const safeImg = p => (/^img\/[\w/.-]+\.(jpg|png|webp)$/.test(String(p)) && !String(p).includes('..') ? p : 'img/lab/base.png');
  const save = () => { try { localStorage.setItem('preview-bag', JSON.stringify(bag)); } catch (e) {} };

  const unitPrice = i => (i.addon ? addonById(i.addon).price : priceOf(i.tier));
  function multibuyPct(nCases) {
    const m = S.multibuy; if (!m || !m.active) return 0;
    return m.tiers.reduce((p, t) => (nCases >= t.minCases ? Math.max(p, t.percentOff) : p), 0);
  }
  function totals() {
    const cases = bag.filter(i => !i.addon), addons = bag.filter(i => i.addon);
    const pct = multibuyPct(cases.length);
    const caseSub = cases.reduce((s, i) => s + unitPrice(i), 0);
    const multiOff = cases.reduce((s, i) => s + Math.round(unitPrice(i) * pct) / 100, 0);
    const goods = caseSub - multiOff + addons.reduce((s, i) => s + unitPrice(i), 0);
    const shipping = !bag.length ? 0 : !cases.length ? S.shippingSealsOnly : goods >= S.freeShippingFrom ? 0 : S.shippingFlat;
    return { nCases: cases.length, pct, multiOff, goods, shipping, total: goods + shipping };
  }
  function nextMultibuy(nCases) {
    const m = S.multibuy; if (!m || !m.active) return null;
    const t = m.tiers.filter(t => t.minCases > nCases).sort((a, b) => a.minCases - b.minCases)[0];
    return t ? { more: t.minCases - nCases, pct: t.percentOff } : null;
  }

  function renderBag() {
    const list = $('#bagItems'); if (!list) return;
    $$('[data-bagcount]').forEach(el => (el.textContent = bag.length));
    list.innerHTML = bag.length ? '' : '<div class="empty">Your bag is empty.</div>';
    bag.forEach((i, n) => {

      const row = document.createElement('div'); row.className = 'item';
      const tile = document.createElement('div'); tile.className = 'tile';
      const im = document.createElement('img'); im.alt = ''; im.src = safeImg(i.img); tile.append(im);
      const mid = document.createElement('div');
      const b = document.createElement('b'); b.textContent = i.addon ? addonById(i.addon).name : `${S.productName} · ${tierById(i.tier).name}`;
      const sp = document.createElement('span'); sp.textContent = String(i.label ?? '').slice(0, 200);
      const rm = document.createElement('button'); rm.type = 'button'; rm.textContent = 'Remove';
      rm.onclick = () => { bag.splice(n, 1); save(); renderBag(); };
      mid.append(b, sp, document.createElement('br'), rm);
      const pr = document.createElement('div'); pr.className = 'price'; pr.textContent = money(unitPrice(i));
      row.append(tile, mid, pr);
      list.appendChild(row);
    });
    const t = totals();
    $('#rowMulti').hidden = !t.multiOff;
    $('#multiLabel').textContent = `${S.multibuy?.label || 'Multi-buy'} (${t.pct}% off ${t.nCases} cases)`;
    $('#multiAmt').textContent = '−' + money(t.multiOff);
    $('#rowShip').hidden = !bag.length;
    $('#shipAmt').textContent = t.shipping ? money(t.shipping) : 'Free';
    $('#bagTotal').textContent = money(t.total);
    const left = S.freeShippingFrom - t.goods;
    $('#shipMsg').textContent = !bag.length ? `Free shipping on orders of ${money(S.freeShippingFrom)} or more`
      : left > 0 ? `${money(left)} away from free shipping` : 'Free shipping on this order';
    $('#shipBar').style.width = Math.min(100, (t.goods / S.freeShippingFrom) * 100) + '%';
    const nx = nextMultibuy(t.nCases);
    $('#multiMsg').textContent = nx && t.nCases ? `Add ${nx.more} more case${nx.more > 1 ? 's' : ''} to save ${nx.pct}% on every case` : '';
    renderAddons();
  }

  function renderAddons() {
    const box = $('#bagAddons'); if (!box) return;
    box.textContent = '';
    (S.addons || []).forEach(a => {
      const row = document.createElement('div'); row.className = 'addon';
      const im = document.createElement('img'); im.alt = ''; im.src = img(a.img);
      const mid = document.createElement('div');
      const b = document.createElement('b'); b.textContent = `${a.name} · ${money(a.price)}`;
      const sp = document.createElement('span'); sp.textContent = a.line;
      mid.append(b, sp);
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn ghost';
      btn.textContent = a.inStock === false ? 'Coming soon' : 'Add'; btn.disabled = a.inStock === false;
      btn.onclick = () => { bag.push({ addon: a.id, label: a.line, img: img(a.img) }); save(); renderBag(); };
      row.append(im, mid, btn); box.append(row);
    });
  }

  const scrim = $('#scrim'), drawer = $('#bag');
  const openBag = () => { renderBag(); scrim.classList.add('open'); drawer.classList.add('open'); };
  const closeBag = () => { scrim.classList.remove('open'); drawer.classList.remove('open'); };
  $$('[data-openbag]').forEach(b => (b.onclick = openBag));
  if (scrim) { scrim.onclick = closeBag; $('#closeBag').onclick = closeBag; }
  const addToBag = item => { bag.push(item); save(); openBag(); };
  renderBag();
  if (location.hash === '#bag' && drawer) openBag();

  const tiersEl = $('#tierRows');
  if (tiersEl && !tiersEl.children.length) S.tiers.forEach(t => {
    const row = document.createElement('div'); row.className = 'tier';
    row.innerHTML = `<div><div class="label">${({ custom: 'Made with you', textured: 'Texture + your colours', gradient: 'Colour fade' })[t.id] || 'Colour'}</div>
      <h3>${t.name}</h3><div class="amt">${money(priceOf(t.id))}</div><p>${t.line}</p>
      <a class="btn ghost" href="#lab" data-tier="${t.id}">Choose ${t.name}</a></div>
      <div class="strip" style="--n:${t.examples.length}">${t.examples.map(e => `<div class="tile"><img loading="lazy" src="${img(e)}" alt="${t.name} example"></div>`).join('')}</div>`;
    tiersEl.appendChild(row);
  });

  const lab = $('#lab');
  if (lab) {
    const st = { tier: 'solid', lid: 'charcoal', body: 'charcoal', finish: 'ribbed', idea: 'initials',
                 texBody: 'sage', texLid: 'sage', gradient: (S.gradients || [])[0]?.id, gradTexture: 'smooth' };
    const fin = id => S.finishes.find(f => f.id === id);
    const caseEl = $('#case'), shot = $('#shot');
    const sw = (el, part) => {
      el.innerHTML = '';
      S.filaments.forEach(f => {
        const b = document.createElement('button'); b.type = 'button';
        b.style.background = f.hex; if (f.silk) b.classList.add('silk');
        b.title = `${f.name} · ${f.line}${f.inStock ? '' : ' · restocking'}`; b.setAttribute('aria-label', b.title);
        b.disabled = !f.inStock; b.dataset.id = f.id; b.onclick = () => { st[part] = f.id; draw(); };
        el.appendChild(b);
      });
    };
    sw($('#lidSw'), 'lid'); sw($('#bodySw'), 'body'); sw($('#texBodySw'), 'texBody'); sw($('#texLidSw'), 'texLid');
    const thumbs = (el, list, key) => {
      el.innerHTML = '';
      list.forEach(o => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.id = o.id;
        b.setAttribute('aria-label', o.name + (o.inStock === false ? ' (coming soon)' : ''));
        b.innerHTML = `<img src="${img(o.img)}" alt="">` + (o.inStock === false ? '<i class="soon">Soon</i>' : '');
        b.onclick = () => {
          st[key] = o.id; if (key === 'finish' && o.preset) { st.texBody = o.preset.body; st.texLid = o.preset.lid; } draw();
        }; el.appendChild(b);
      });
    };
    thumbs($('#finThumbs'), S.finishes, 'finish'); thumbs($('#ideaThumbs'), S.customIdeas, 'idea'); (() => {
      const el = $('#gradThumbs'); if (!el) return; el.textContent = '';
      (S.gradients || []).forEach(g => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.id = g.id; b.className = 'gswatch';
        b.setAttribute('aria-label', `${g.name}: ${g.note}` + (g.inStock === false ? ' (coming soon)' : ''));
        if (g.img) { const im = document.createElement('img'); im.alt = ''; im.src = img(g.img); b.append(im); }
        else [...g.bands].reverse().forEach(id => { const band = document.createElement('i'); band.style.background = fil(id).hex; b.append(band); });
        const nm = document.createElement('span'); nm.textContent = g.name; b.append(nm);
        if (g.inStock === false) { const so = document.createElement('em'); so.className = 'soon'; so.textContent = 'Soon'; b.append(so); }
        b.onclick = () => { st.gradient = g.id; draw(); }; el.append(b);
      });
    })();

    const chips = (el, list, key) => {
      if (!el) return; el.textContent = '';
      list.forEach(o => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.id = o.id; b.textContent = o.name;
        b.disabled = o.inStock === false; b.title = o.inStock === false ? `${o.name} · coming soon` : o.name;
        b.onclick = () => { st[key] = o.id; draw(); }; el.append(b);
      });
    };
    chips($('#texChips'), S.finishes, 'finish');
    chips($('#gradTexChips'), [{ id: 'smooth', name: 'Smooth' }, ...S.finishes.filter(f => f.colourable)], 'gradTexture');
    const dev = $('#devChips');
    if (dev) dev.innerHTML = (S.texturesInDevelopment || []).map(t => `<span class="chip" title="${t.note}">${t.name}</span>`).join('');
    if (dev && !(S.texturesInDevelopment || []).length) dev.closest('.devlist').hidden = true;
    $$('#tabs button').forEach(b => (b.onclick = () => { st.tier = b.dataset.tier; draw(); }));

    function draw() {
      $$('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tier === st.tier));
      $$('[data-pane]').forEach(p => (p.hidden = p.dataset.pane !== st.tier));
      const solid = st.tier === 'solid';
      caseEl.hidden = !solid; $('#floor').hidden = !solid; shot.hidden = solid;
      let label, pic, soon = false;
      if (solid) {
        const L = fil(st.lid), B = fil(st.body);
        $('#tLid').style.backgroundColor = L.hex; $('#tBody').style.backgroundColor = B.hex;
        $('#sLid').style.opacity = L.silk ? .55 : 0; $('#sBody').style.opacity = B.silk ? .5 : 0;
        $('#lidNow').textContent = `${L.name} · ${L.line}`; $('#bodyNow').textContent = `${B.name} · ${B.line}`;
        $$('#lidSw button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.lid));
        $$('#bodySw button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.body));
        label = st.lid === st.body ? `${L.name}, lid and body` : `${L.name} lid · ${B.name} body`;
        const known = { 'charcoal/charcoal': 's1_charcoal_cad', 'charcoal/bone': 's2_bone_charcoal_cad', 'ivory/terracotta': 's3_terracotta_ivory_cad', 'silver/marine': 's4_navy_silksilver_cad' };
        pic = known[`${st.lid}/${st.body}`] ? img(known[`${st.lid}/${st.body}`]) : 'img/lab/base.png';
        $('#stageNote').textContent = 'Colour preview';
      } else if (st.tier === 'textured') {
        const o = fin(st.finish);
        const colourable = !!o.colourable;
        $('#texColours').hidden = !colourable; $('#texFixed').hidden = colourable;
        $$('#finThumbs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.finish));
        $$('#texChips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.finish));
        shot.src = img(o.img); shot.alt = `${o.name}: ${o.note}`; pic = img(o.img);
        if (colourable) {
          if (!fil(st.texBody)?.inStock) st.texBody = o.preset.body;
          if (!fil(st.texLid)?.inStock) st.texLid = o.preset.lid;
          const B = fil(st.texBody), L = fil(st.texLid);
          $('#texBodyNow').textContent = `${B.name} · ${B.line}`; $('#texLidNow').textContent = `${L.name} · ${L.line}`;
          $$('#texBodySw button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.texBody));
          $$('#texLidSw button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.texLid));
          label = `${o.name} · ${B.name} body · ${L.name} lid`;
          const asShown = o.preset && o.preset.body === st.texBody && o.preset.lid === st.texLid;
          $('#stageNote').textContent = asShown ? 'Render from the print file' : `Texture shown in ${fil(o.preset.body).name}; yours prints in your colours`;
          st._options = { finish: o.id, body: st.texBody, lid: st.texLid };
        } else {
          label = o.name; $('#stageNote').textContent = 'Render from the print file'; st._options = { finish: o.id };
        }
        $('#finNow').textContent = `${o.name} · ${o.note}` + (o.inStock === false ? ' · coming soon' : '');
        soon = o.inStock === false;
      } else if (st.tier === 'gradient') {
        const g = (S.gradients || []).find(x => x.id === st.gradient);
        const tex = st.gradTexture === 'smooth' ? null : fin(st.gradTexture);
        $$('#gradThumbs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.gradient));
        $$('#gradTexChips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.gradTexture));
        const gimg = st.gradTexture === 'ribbed' && g.imgRib ? g.imgRib : g.img || 't4_gradient_rose_cad';
        shot.src = img(gimg); shot.alt = `${g.name}: ${g.note}`; pic = img(gimg);
        label = tex ? `${g.name} · ${tex.name}` : g.name;
        $('#gradNow').textContent = `${g.name} · ${g.note}` + (g.inStock === false ? ' · coming soon' : '');
        $('#stageNote').textContent = !g.img ? `${g.name} render coming soon · colours on the swatch`
          : tex && !(tex.id === 'ribbed' && g.imgRib) ? `Shown smooth; yours has the ${tex.name.toLowerCase()} texture` : 'Render from the print file';
        st._options = { gradient: g.id, texture: st.gradTexture };
        soon = g.inStock === false || (tex && tex.inStock === false);
      } else {
        const o = S.customIdeas.find(x => x.id === st.idea);
        shot.src = img(o.img); shot.alt = `${o.name}: ${o.note}`;
        $$('#ideaThumbs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === st.idea));
        $('#ideaNow').textContent = `${o.name} · ${o.note}`;
        label = o.name; pic = img(o.img);
        $('#stageNote').textContent = 'Render from the print file';
        st._options = { idea: o.id };
      }
      const t = tierById(st.tier);
      $('#labTotal').textContent = money(priceOf(st.tier));
      $('#labWas').textContent = saleOn(st.tier) ? money(t.price) : '';
      $('#labSummary').textContent = `${t.name} · ${label}`;
      st._label = label; st._pic = pic; st._soon = soon;
      $('#addLab').textContent = soon ? 'Coming soon' : 'Add to bag'; $('#addLab').disabled = soon;
    }
    $('#addLab').onclick = () => {
      if (st.tier === 'custom' && !$('#brief').value.trim()) { toast('Add a line about your design first'); $('#brief').focus(); return; }
      const options = st.tier === 'solid' ? { lid: st.lid, body: st.body } : st.tier === 'custom' ? { ...st._options, brief: $('#brief').value.trim().slice(0, 500) } : st._options;
      addToBag({ tier: st.tier, options, label: st._label + (st.tier === 'custom' ? ' (proof first)' : ''), img: st._pic });
    };

    const fromHash = () => {
      const m = location.hash.match(/^#lab=(\w+):?([\w-]*):?([\w-]*)/); if (!m || !tierById(m[1])) return;
      st.tier = m[1];
      if (m[1] === 'solid') { if (m[2]) st.lid = m[2]; if (m[3]) st.body = m[3]; }
      if (m[1] === 'textured' && m[2] && fin(m[2])) { st.finish = m[2]; const o = fin(m[2]); if (o.preset) { st.texBody = o.preset.body; st.texLid = o.preset.lid; } }
      if (m[1] === 'gradient' && m[2] && (S.gradients || []).some(g => g.id === m[2])) st.gradient = m[2];
      if (m[1] === 'custom' && m[2]) st.idea = m[2];
      draw(); lab.scrollIntoView();
    };
    $$('[data-tier]').forEach(a => a.addEventListener('click', () => { st.tier = a.dataset.tier; draw(); }));
    draw(); fromHash(); addEventListener('hashchange', fromHash);
  }

  const cg = $('#cgrid');
  if (cg) {
    let filter = 'all';
    const pre = cg.children.length > 0;
    const drawC = () => {
      if (pre) { $$('a', cg).forEach(x => (x.hidden = filter !== 'all' && x.dataset.tier !== filter)); $$('#filters button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === filter)); return; }
      cg.innerHTML = '';
      S.collection.filter(c => filter === 'all' || c.tier === filter).forEach(c => {
        const a = document.createElement('a'); a.href = c.href || `index.html#lab=${c.go}`;
        a.innerHTML = `<div class="tile"><img loading="lazy" src="${img(c.img)}" alt="${c.name}"></div>
          <b>${c.name}</b><span><em style="font-style:normal">${c.detail}</em><span class="price">${money(c.price != null ? c.price : priceOf(c.tier))}</span></span>`;
        cg.appendChild(a);
      });
      $$('#filters button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === filter));
    };
    $$('#filters button').forEach(b => (b.onclick = () => { filter = b.dataset.f; drawC(); }));
    const pl = $('#productList');
    if (pl && S.products.length > 1) pl.hidden = false;
    drawC();
  }

  const film = $('#film'); if (film) film.hidden = !S.showFilm;

  let tsLoading = null;
  const loadTurnstile = () => tsLoading || (tsLoading = new Promise((ok, no) => {
    const sc = document.createElement('script');
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; sc.async = true;
    sc.onload = () => ok(window.turnstile); sc.onerror = () => no(new Error('turnstile'));
    document.head.append(sc);
  }));
  function botCheck(form, action, before) {
    if (!S.joinEndpoint || !S.turnstileSiteKey) return null;
    const box = document.createElement('div'); box.className = 'ts';
    (before || $('button[type=submit]', form)).before(box);
    let id = null;
    loadTurnstile().then(ts => { id = ts.render(box, { sitekey: S.turnstileSiteKey, action, size: 'flexible' }); }).catch(() => {});
    return { token: () => (id !== null && window.turnstile ? window.turnstile.getResponse(id) || '' : ''),
             reset: () => { if (id !== null && window.turnstile) window.turnstile.reset(id); } };
  }
  const CONSENT_VERSION = 'launch-v1';

  $$('form[data-join]').forEach(f => {
    const contact = f.dataset.join === 'contact';
    const check = botCheck(f, contact ? 'contact' : 'join');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const msg = $('.joinmsg', f), btn = $('button[type=submit]', f);
      const show = t => { msg.hidden = false; msg.textContent = t; };

      if (!S.joinEndpoint || !S.turnstileSiteKey) { show(contact ? 'Messages open in the next few days. Please check back soon.' : 'The list opens in the next few days. Please check back soon.'); return; }
      const fd = Object.fromEntries(new FormData(f).entries());
      const turnstile = check ? check.token() : '';
      if (!turnstile) { show('Please complete the quick check above, then try again.'); return; }
      const data = contact
        ? { email: fd.email, message: fd.message, page: location.pathname, turnstile }
        : { email: fd.email, consent_version: CONSENT_VERSION, page: location.pathname, turnstile };
      btn.disabled = true;
      try {
        const r = await fetch(contact ? '/api/contact' : S.joinEndpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
        if (!r.ok) throw new Error(r.status);
        f.reset(); show(contact ? 'Thanks. We will reply to your email.' : "You're on the list. We'll tell you when ordering opens.");
      } catch (err) { show('That did not go through. Please try again in a minute.'); }
      check && check.reset();
      btn.disabled = false;
    });
  });

  const PHOTO_EDGE = 1024, PHOTO_MAX = 750 * 1024;
  const shrink = file => new Promise((ok, no) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return no(new Error('type'));
    if (file.size > 15e6) return no(new Error('size'));
    const im = new Image(), u = URL.createObjectURL(file);
    im.onload = () => {
      const k = Math.min(1, PHOTO_EDGE / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      const d = c.toDataURL('image/jpeg', 0.8);
      d.length * 0.75 > PHOTO_MAX ? no(new Error('size')) : ok(d);
    };
    im.onerror = () => no(new Error('type')); im.src = u;
  });
  $$('[data-colour-request]').forEach((box, n) => {
    const id = k => `cr${n}-${k}`;
    const f = document.createElement('form'); f.className = 'creq'; f.noValidate = true;
    f.innerHTML = `
      <div class="row2">
        <label for="${id('name')}">Colour name<input id="${id('name')}" name="colour" maxlength="60" placeholder="e.g. Forest green, Oat, Burnt orange" autocomplete="off"></label>
        <label for="${id('hex')}">Closest swatch<input id="${id('hex')}" name="hex" type="color" value="#8e9f8b"></label>
      </div>
      <div class="row2">
        <label for="${id('finish')}">Finish<select id="${id('finish')}" name="finish">${S.colourFinishes.map(x => `<option>${x}</option>`).join('')}</select></label>
        <fieldset><legend>For the</legend>${['both', 'lid', 'body'].map(x => `<label class="pill"><input type="radio" name="part" value="${x}"${x === 'both' ? ' checked' : ''}>${x === 'both' ? 'Lid and body' : x[0].toUpperCase() + x.slice(1)}</label>`).join('')}</fieldset>
      </div>
      <label for="${id('note')}">Anything else<textarea id="${id('note')}" name="note" maxlength="500" placeholder="A shade, a brand colour, something it should match"></textarea></label>
      <label for="${id('photo')}">Reference photo <span class="opt-l">optional, JPG/PNG/WebP</span><input id="${id('photo')}" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <label for="${id('email')}">Your email<input id="${id('email')}" name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
      <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
      <div class="buyrow"><button class="btn" type="submit">Send request</button></div>
      <p class="small">We use your email only to tell you once if we make this colour. Nothing is sent automatically, and we never share it. <a href="policies.html#privacy">Privacy</a></p>
      <p class="small joinmsg" role="status" hidden></p>`;
    box.appendChild(f);
    const t0 = Date.now(), msg = $('.joinmsg', f), btn = $('button[type=submit]', f);
    const check = botCheck(f, 'colour', $('.buyrow', f));
    const show = (t, bad) => { msg.hidden = false; msg.textContent = t; msg.classList.toggle('bad', !!bad); };
    let hexTouched = false; $('input[type=color]', f).addEventListener('input', () => (hexTouched = true));
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f).entries());
      if (!hexTouched) d.hex = '';
      d.colour = d.colour.trim(); d.note = d.note.trim();
      if (!d.colour && !hexTouched && !d.note) return show('Add a colour name, pick a swatch, or describe it.', true);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email.trim())) return show('Please add a valid email.', true);
      if (!S.colourEndpoint || !S.turnstileSiteKey) return show('Colour requests open in the next few days. Please check back soon.');
      btn.disabled = true;
      try {
        const file = $('input[type=file]', f).files[0];
        if (file) d.photo = await shrink(file).catch(err => { throw new Error('photo-' + err.message); });
        d.t = Date.now() - t0; d.page = location.pathname;
        d.turnstile = check ? check.token() : '';
        if (!d.turnstile) throw new Error('check');
        const r = await fetch(S.colourEndpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
        if (r.status === 429) throw new Error('rate');
        if (!r.ok) throw new Error(String(r.status));
        f.reset(); hexTouched = false; check && check.reset();
        show('Thanks, your colour is on the list. If we make it, we’ll email you once.');
      } catch (err) {
        show(err.message.startsWith('photo') ? 'That photo didn’t work. Try a JPG or PNG under 15 MB, or leave it out.'
          : err.message === 'rate' ? 'Thanks, we’ve got a few from you already. Try again in an hour.'
          : err.message === 'check' ? 'Please complete the quick check above, then send again.'
          : 'That didn’t go through. Please try again in a minute.', true);
      }
      btn.disabled = false;
    });
  });

  const cf = $('#customForm');
  if (cf) cf.onsubmit = e => { e.preventDefault(); toast('Proof requests open at launch.'); };
})();
