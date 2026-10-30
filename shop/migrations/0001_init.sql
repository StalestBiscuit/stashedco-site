-- Stashed shop, phase 1 (guest checkout). brand/shop/PLAN.md §3; security/shop-security-requirements.md.
-- No raw IPs anywhere (ip_hash = HMAC(IP_PEPPER, ip), SEC-DATA-2). Retention: src/retention.js (SEC-DATA-1).

CREATE TABLE IF NOT EXISTS checkout_intents (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_session_id TEXT UNIQUE,
  ref TEXT NOT NULL UNIQUE,
  status_token_sha256 TEXT NOT NULL UNIQUE,      -- SEC-PAY-6: the thanks page looks orders up by this, never by ref
  email TEXT,
  items_json TEXT NOT NULL,                      -- the priced lines we sent (no card data, ever)
  subtotal_cents INTEGER NOT NULL, multi_off_cents INTEGER NOT NULL, code TEXT, code_off_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL, quoted_total_cents INTEGER NOT NULL,
  marketing_opt_in INTEGER NOT NULL DEFAULT 0,
  discount_won TEXT,                             -- 'multibuy' | 'code' | NULL (codes never stack with mix and match)
  catalogue_version TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  status_token_sha256 TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  provider_session_id TEXT NOT NULL UNIQUE,      -- SEC-PAY-5: one order per session
  provider_payment_id TEXT,
  status TEXT NOT NULL,                          -- paid | flagged | printing | packed | shipped | delivered | refunded | disputed
  flag_reason TEXT,
  email TEXT, ship_name TEXT, ship_address_json TEXT,
  subtotal_cents INTEGER, multi_off_cents INTEGER, code TEXT, code_off_cents INTEGER, shipping_cents INTEGER,
  total_cents INTEGER, paid_cents INTEGER, currency TEXT NOT NULL DEFAULT 'AUD',
  marketing_opt_in INTEGER NOT NULL DEFAULT 0,
  catalogue_version TEXT,
  tracking_carrier TEXT, tracking_no TEXT,
  created_at TEXT NOT NULL, paid_at TEXT, shipped_at TEXT, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS orders_payment ON orders(provider_payment_id);

CREATE TABLE IF NOT EXISTS order_items (
  order_id TEXT NOT NULL REFERENCES orders(id),
  line INTEGER NOT NULL,
  product TEXT NOT NULL, tier TEXT NOT NULL, options_json TEXT NOT NULL,
  label TEXT NOT NULL, unit_cents INTEGER NOT NULL, qty INTEGER NOT NULL,
  PRIMARY KEY (order_id, line)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,                     -- SEC-PAY-5: inserted in the SAME batch as the order rows
  type TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS list_signups (        -- the "tell me when ordering opens" list: NOT a marketing list (SEC-MAIL-5)
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  kind TEXT NOT NULL,                            -- launch-notice
  consent_text_version TEXT NOT NULL,            -- SEC-MAIL-2 / finding F8
  source_page TEXT,
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (email, kind)
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, message TEXT NOT NULL, page TEXT, ip_hash TEXT, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS colour_requests (
  id TEXT PRIMARY KEY, colour TEXT, hex TEXT, finish TEXT, part TEXT, note TEXT, email TEXT NOT NULL,
  photo_key TEXT, page TEXT, ip_hash TEXT, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);

CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, detail TEXT, email_hash TEXT, ip_hash TEXT, at TEXT NOT NULL
);
