-- Integrações: Traqueamento (UTMify, Meta, TikTok), Links de Traqueamento e Webhooks.
-- Só cria tabelas novas; não mexe em nada que já existe.

-- Conta vinculada por bot. scope: 'all' (todos), 'web' (Loja Web) ou o id do bot.
CREATE TABLE IF NOT EXISTS tracking_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  scope text NOT NULL,
  provider text NOT NULL, -- 'utmify' | 'meta' | 'tiktok'
  external_id text,       -- id do pixel (Meta/TikTok)
  token_encrypted text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, scope, provider)
);

CREATE TABLE IF NOT EXISTS tracking_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  bot_id uuid NOT NULL REFERENCES telegram_bots(id) ON DELETE CASCADE,
  backup_bot_id uuid REFERENCES telegram_bots(id) ON DELETE SET NULL,
  use_backup boolean NOT NULL DEFAULT false,
  utm jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tracking_links_store_idx ON tracking_links(store_id, created_at);

CREATE TABLE IF NOT EXISTS tracking_clicks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES tracking_links(id) ON DELETE CASCADE,
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  params jsonb NOT NULL DEFAULT '{}'::jsonb, -- utm_*, src, sck, fbclid, ttclid
  telegram_user_id text,
  started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tracking_clicks_link_idx ON tracking_clicks(link_id, created_at);
CREATE INDEX IF NOT EXISTS tracking_clicks_user_idx ON tracking_clicks(store_id, telegram_user_id, started_at);

CREATE TABLE IF NOT EXISTS tracking_conversions (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  link_id uuid NOT NULL REFERENCES tracking_links(id) ON DELETE CASCADE,
  click_id uuid REFERENCES tracking_clicks(id) ON DELETE SET NULL,
  amount_cents integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tracking_conversions_link_idx ON tracking_conversions(link_id);

CREATE TABLE IF NOT EXISTS seller_webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  name text NOT NULL,
  url text NOT NULL,
  events jsonb NOT NULL DEFAULT '[]'::jsonb, -- ["lead","order_created","payment_approved"]
  secret_encrypted text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seller_webhooks_store_idx ON seller_webhooks(store_id);

-- Eventos e fila de entregas (webhooks e pixels), com novas tentativas.
CREATE TABLE IF NOT EXISTS integration_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  kind text NOT NULL,
  dedupe_key text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS integration_events_created_idx ON integration_events(created_at);

CREATE TABLE IF NOT EXISTS integration_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES integration_events(id) ON DELETE CASCADE,
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  webhook_id uuid REFERENCES seller_webhooks(id) ON DELETE CASCADE,
  integration_id uuid REFERENCES tracking_integrations(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending', -- 'pending' | 'sending' | 'success' | 'failed'
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_status integer,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS integration_deliveries_queue_idx ON integration_deliveries(next_attempt_at) WHERE status IN ('pending', 'sending');
CREATE INDEX IF NOT EXISTS integration_deliveries_webhook_idx ON integration_deliveries(webhook_id, created_at);
CREATE INDEX IF NOT EXISTS integration_deliveries_integration_idx ON integration_deliveries(integration_id, created_at);
