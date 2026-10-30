window.SITE = {

  brandName: "Stashed",

  logo: null,

  socialsLive: false,
  socials: { tiktok: 'stashedcoau', instagram: 'stashedcoau', threads: 'stashedcoau', x: 'stashedcoau',
             youtube: 'stashedcoau', pinterest: 'stashedcoau', reddit: 'stashedcoau', facebook: 'stashedcoau' },
  productName: 'The Double',
  descriptor: 'Sealed pocket case',

  currency: 'AUD',
  locale: 'en-AU',

  freeShippingFrom: 50,
  shippingFlat: 10,
  shippingSealsOnly: 4,
  dispatchNote: null,
  announce: 'Ordering opens soon · join the list',

  joinEndpoint: /(\.pages\.dev|stashedco\.com\.au)$/.test(location.hostname) ? '/api/join' : null,

  turnstileSiteKey: '0x4AAAAAAFtPSyqKOJxGOQXw',
  contactEmail: null,

  showFilm: false,

  sale: { active: false, label: '', percentOff: 0, tiers: ['solid', 'textured', 'gradient', 'custom'], endsAt: null },

  multibuy: { active: true, label: 'Mix and match', tiers: [{ minCases: 3, percentOff: 10 }] },

  tiers: [
    { id: 'solid', name: 'Solid', price: 20,
      line: 'One solid colour, or one colour for the lid and another for the body. Matte, basic or silk.',
      examples: ['s1_charcoal_cad', 's2_bone_charcoal_cad', 's3_terracotta_ivory_cad', 's4_navy_silksilver_cad'] },
    { id: 'textured', name: 'Textured', price: 30,
      line: 'Pick a texture, then your body and lid colours. Or start from a finished one: ribbed, linen, fluted, wood-look, marble and more.',
      examples: ['t1_ribbed_sage_cad', 't7_linen_bone', 't6_woodlook_walnut', 't7_dot_marine'] },

    { id: 'gradient', name: 'Gradient', price: 35,
      line: 'A colour fade from top to bottom, smooth or on a texture. Each one shifts slightly, so yours is one of a kind.',
      examples: ['t8_grad_ocean', 't8_grad_sunset_rib', 't8_grad_forest', 't4_gradient_rose_cad'] },
    { id: 'custom', name: 'Custom', price: 45,
      line: 'Your initials, your colours in bands, or a relief pattern of your own. You approve a proof before we print.',
      examples: ['c1_initials_gold_cad', 'c2_colourblock_cad', 'c4_topo_stone_cad'] }
  ],

  filaments: [
    { id: 'charcoal',  name: 'Charcoal',     line: 'PLA Matte', hex: '#33363A', inStock: true },
    { id: 'black',     name: 'Black',        line: 'PLA Basic', hex: '#1E1E1E', inStock: true },
    { id: 'bone',      name: 'Bone White',   line: 'PLA Matte', hex: '#EDE6D8', inStock: true },
    { id: 'ivory',     name: 'Ivory White',  line: 'PLA Matte', hex: '#F2EBDD', inStock: true },
    { id: 'ash',       name: 'Ash Grey',     line: 'PLA Matte', hex: '#ABACAB', inStock: true },
    { id: 'terracotta',name: 'Terracotta',   line: 'PLA Matte', hex: '#B5583A', inStock: true },
    { id: 'sage',      name: 'Sage',         line: 'PLA Matte', hex: '#8E9F8B', inStock: true },
    { id: 'marine',    name: 'Marine Blue',  line: 'PLA Matte', hex: '#203E60', inStock: true },
    { id: 'silver',    name: 'Silk Silver',  line: 'PLA Silk+', hex: '#C3C7CC', silk: true, inStock: true },
    { id: 'champagne', name: 'Champagne',    line: 'PLA Silk+', hex: '#D8C49E', silk: true, inStock: true },
    { id: 'gold',      name: 'Silk Gold',    line: 'PLA Silk+', hex: '#C29A4E', silk: true, inStock: true },
    { id: 'sakura',    name: 'Sakura Pink',  line: 'PLA Matte', hex: '#EDC6CB', inStock: false }
  ],

  finishes: [
    { id: 'ribbed',   name: 'Ribbed',      note: 'Vertical flutes · sage matte',   img: 't1_ribbed_sage_cad', colourable: true, preset: { body: 'sage', lid: 'sage' } },

    { id: 'woodlook', name: 'Wood-look', note: 'Modelled grain · wood-tone matte · charcoal lid', img: 't6_woodlook_walnut', inStock: false, colourable: false },
    { id: 'marble',   name: 'Marble',      note: 'Speckled white · every one differs', img: 't3_marble_charcoal_cad', colourable: false },
    { id: 'knurled',  name: 'Knurled',     note: 'Soft grip knurl · ivory matte',      img: 't5_knurled_cad', colourable: true, preset: { body: 'ivory', lid: 'ivory' } },
    { id: 'wave',     name: 'Wave',        note: 'Horizontal ridges · ivory matte', img: 't5_wave_cad', colourable: true, preset: { body: 'ivory', lid: 'ivory' } },
    { id: 'hex',      name: 'Hex',         note: 'Raised honeycomb · ivory matte',  img: 't5_hex_cad', colourable: true, preset: { body: 'ivory', lid: 'ivory' } },
    { id: 'faceted',  name: 'Faceted',     note: 'Flat planes, sharp creases',      img: 't5_faceted_cad', colourable: true, preset: { body: 'ivory', lid: 'ivory' } },

    { id: 'linen',       name: 'Linen',       note: 'Woven cross-hatch · bone matte',       img: 't7_linen_bone',          inStock: true, colourable: true, preset: { body: 'bone', lid: 'bone' } },
    { id: 'diamond',     name: 'Diamond',     note: 'Crisp diamond grip · charcoal matte',  img: 't7_diamond_charcoal',    inStock: true, colourable: true, preset: { body: 'charcoal', lid: 'charcoal' } },
    { id: 'fluted',      name: 'Fluted',      note: 'Recessed column flutes · ivory matte', img: 't7_fluted_ivory',        inStock: true, colourable: true, preset: { body: 'ivory', lid: 'ivory' } },
    { id: 'brushed',     name: 'Brushed',     note: 'Subtle brushed striations · silk silver',    img: 't7_brushed_silver',      inStock: true, colourable: true, preset: { body: 'silver', lid: 'silver' } },
    { id: 'pinstripe',   name: 'Pinstripe',   note: 'Fine horizontal grooves · sage matte', img: 't7_pinstripe_sage',      inStock: true, colourable: true, preset: { body: 'sage', lid: 'sage' } },
    { id: 'herringbone', name: 'Herringbone', note: 'Chevron ridges · wood-tone matte',     img: 't7_herringbone_caramel', inStock: false, colourable: false },
    { id: 'dot',         name: 'Dot grid',    note: 'Raised dome grid · marine matte',      img: 't7_dot_marine',          inStock: true, colourable: true, preset: { body: 'marine', lid: 'marine' } },
    { id: 'felt',        name: 'Felt',        note: 'Soft fuzzy surface · stone',           img: 't7_felt_stone',          inStock: false, colourable: true, preset: { body: 'ash', lid: 'ash' } }
  ],

  texturesInDevelopment: [],

  colourEndpoint: /(\.pages\.dev|stashedco\.com\.au)$/.test(location.hostname) ? '/api/colour'
    : /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && location.port === '8802' ? '/api/colour' : null,
  colourFinishes: ['Matte', 'Basic (satin)', 'Silk / metallic', 'Wood-look', 'Marble / speckled', 'Gradient', 'Not sure'],

  gradients: [
    { id: 'mono', name: 'Mono', note: 'Black, ash and charcoal bands', bands: ['black', 'charcoal', 'ash'], img: 't8_grad_mono', imgRib: 't8_grad_mono_rib', inStock: false },
    { id: 'ocean', name: 'Ocean', note: 'Marine, sage and ivory bands', bands: ['marine', 'sage', 'ivory'], img: 't8_grad_ocean', imgRib: 't8_grad_ocean_rib', inStock: false },
    { id: 'sunset', name: 'Sunset', note: 'Terracotta, champagne and ivory bands', bands: ['terracotta', 'champagne', 'ivory'], img: 't8_grad_sunset', imgRib: 't8_grad_sunset_rib', inStock: false },
    { id: 'forest', name: 'Forest', note: 'Charcoal, sage and bone bands', bands: ['charcoal', 'sage', 'bone'], img: 't8_grad_forest', imgRib: 't8_grad_forest_rib', inStock: false },
    { id: 'spool',  name: 'One of a kind', note: 'A true fade from a gradient spool · no two alike · lid and body differ', img: 't4_gradient_rose_cad', inStock: false }
  ],

  customIdeas: [
    { id: 'initials', name: 'Initials',       note: 'Recessed and gold-filled on the front', img: 'c1_initials_gold_cad' },
    { id: 'bands',    name: 'Colour bands',   note: 'Two to four colours, your order',       img: 'c2_colourblock_cad' },
    { id: 'relief',   name: 'Relief pattern', note: 'A map, a pattern, a place',             img: 'c4_topo_stone_cad' }

  ],

  products: [
    { id: 'the-double', name: 'The Double', type: 'Sealed pocket case', fromPrice: 20, url: 'index.html', image: 't1_ribbed_sage_cad', status: 'preview' }
  ],

  addons: [
    { id: 'seals-10', name: 'Replacement seals', line: 'Spare seals for your case · pack of 10 · fits every Double', price: 5, img: 'seals_10', inStock: false }
  ],

  collection: [
    { name: 'Charcoal',         tier: 'solid',    img: 's1_charcoal_cad',         detail: 'Matte charcoal, lid and body', go: 'solid:charcoal:charcoal' },
    { name: 'Bone & Charcoal',  tier: 'solid',    img: 's2_bone_charcoal_cad',    detail: 'Bone body · charcoal lid',      go: 'solid:charcoal:bone' },
    { name: 'Terracotta',       tier: 'solid',    img: 's3_terracotta_ivory_cad', detail: 'Terracotta body · ivory lid',   go: 'solid:ivory:terracotta' },
    { name: 'Marine & Silver',  tier: 'solid',    img: 's4_navy_silksilver_cad',  detail: 'Marine body · silk silver lid', go: 'solid:silver:marine' },
    { name: 'Ribbed Sage',      tier: 'textured', img: 't1_ribbed_sage_cad',      detail: 'Fluted body · sage matte',      go: 'textured:ribbed' },
    { name: 'Wood-look',        tier: 'textured', img: 't6_woodlook_walnut',  detail: 'Modelled grain · coming soon',  go: 'textured:woodlook' },
    { name: 'Marble',           tier: 'textured', img: 't3_marble_charcoal_cad',  detail: 'Speckled white · charcoal lid', go: 'textured:marble' },
    { name: 'Ocean gradient',  tier: 'gradient', img: 't8_grad_ocean',      detail: 'Marine, sage, ivory · coming soon',     go: 'gradient:ocean' },
    { name: 'Sunset gradient', tier: 'gradient', img: 't8_grad_sunset_rib', detail: 'Ribbed bands · coming soon',             go: 'gradient:sunset' },
    { name: 'Forest gradient', tier: 'gradient', img: 't8_grad_forest',     detail: 'Charcoal, sage, bone · coming soon',     go: 'gradient:forest' },
    { name: 'Mono gradient',   tier: 'gradient', img: 't8_grad_mono_rib',   detail: 'Ribbed black bands · coming soon',       go: 'gradient:mono' },
    { name: 'One of a kind gradient', tier: 'gradient', img: 't4_gradient_rose_cad', detail: 'A true fade · coming soon', go: 'gradient:spool' },
    { name: 'Knurled',          tier: 'textured', img: 't5_knurled_cad',          detail: 'Soft grip knurl',          go: 'textured:knurled' },
    { name: 'Faceted',          tier: 'textured', img: 't5_faceted_cad',          detail: 'Flat planes, sharp creases',    go: 'textured:faceted' },
    { name: 'Linen',            tier: 'textured', img: 't7_linen_bone',          detail: 'Woven cross-hatch',  go: 'textured:linen' },
    { name: 'Diamond',          tier: 'textured', img: 't7_diamond_charcoal',    detail: 'Crisp diamond grip', go: 'textured:diamond' },
    { name: 'Fluted',           tier: 'textured', img: 't7_fluted_ivory',        detail: 'Column flutes',      go: 'textured:fluted' },
    { name: 'Brushed',          tier: 'textured', img: 't7_brushed_silver',      detail: 'Subtle striations',  go: 'textured:brushed' },
    { name: 'Pinstripe',        tier: 'textured', img: 't7_pinstripe_sage',      detail: 'Fine grooves',       go: 'textured:pinstripe' },
    { name: 'Herringbone',      tier: 'textured', img: 't7_herringbone_caramel', detail: 'Wood-tone chevrons · coming soon', go: 'textured:herringbone' },
    { name: 'Dot Grid',         tier: 'textured', img: 't7_dot_marine',          detail: 'Raised domes',       go: 'textured:dot' },
    { name: 'Felt',             tier: 'textured', img: 't7_felt_stone',          detail: 'Soft fuzzy surface · coming soon', go: 'textured:felt' },
    { name: 'Initials',         tier: 'custom',   img: 'c1_initials_gold_cad',    detail: 'Recessed, gold-filled',         go: 'custom:initials' },
    { name: 'Colour Bands',     tier: 'custom',   img: 'c2_colourblock_cad',      detail: 'Your colours, your order',      go: 'custom:bands' },
    { name: 'Relief',           tier: 'custom',   img: 'c4_topo_stone_cad',       detail: 'Map or pattern relief',         go: 'custom:relief' },
    { name: 'Replacement seals', tier: 'extra', img: 'seals_10', detail: 'Pack of 10 · coming soon', price: 5, href: 'index.html#bag' }
  ]
};
