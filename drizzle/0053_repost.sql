-- Automações → Repost: conta do Telegram conectada e regras de repost automático.
-- Só cria tabelas novas; não mexe em nada que já existe.

-- Conta pessoal do Telegram conectada (uma por loja). A sessão fica criptografada.
CREATE TABLE IF NOT EXISTS repost_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL UNIQUE REFERENCES stores(id) ON DELETE CASCADE,
  phone text NOT NULL,
  session_enc text,                   -- sessão do Telegram (criptografada)
  phone_code_hash text,               -- login em andamento (código enviado)
  status text NOT NULL DEFAULT 'pending', -- 'pending' | 'code_sent' | 'password' | 'active' | 'expired' | 'disconnected'
  tg_user_id text,
  tg_name text,
  tg_username text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Regra: de um canal de origem para vários destinos, com as trocas de legenda.
CREATE TABLE IF NOT EXISTS repost_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES repost_accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  source jsonb NOT NULL,                       -- { id, title, username }
  dests jsonb NOT NULL DEFAULT '[]'::jsonb,    -- [{ id, title, username }]
  options jsonb NOT NULL DEFAULT '{}'::jsonb,  -- tipos de mídia, filtros, trocas, mensagem padrão
  active boolean NOT NULL DEFAULT false,
  last_message_id bigint NOT NULL DEFAULT 0,   -- último post da origem já tratado
  sent_count integer NOT NULL DEFAULT 0,
  skipped_count integer NOT NULL DEFAULT 0,
  error_count integer NOT NULL DEFAULT 0,
  last_error text,
  last_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS repost_rules_store_idx ON repost_rules(store_id, created_at);
CREATE INDEX IF NOT EXISTS repost_rules_active_idx ON repost_rules(active) WHERE active;

-- Histórico: um registro por post tratado (enviado, pulado ou com erro).
CREATE TABLE IF NOT EXISTS repost_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL REFERENCES repost_rules(id) ON DELETE CASCADE,
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  source_message_id bigint,
  status text NOT NULL,           -- 'sent' | 'skipped' | 'error'
  detail text,
  preview text,                   -- começo da legenda
  dests_ok integer NOT NULL DEFAULT 0,
  dests_total integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS repost_logs_rule_idx ON repost_logs(rule_id, created_at DESC);

-- Motor (servidor à parte): sinal de vida para o painel mostrar se está ligado.
CREATE TABLE IF NOT EXISTS repost_worker_heartbeat (
  id text PRIMARY KEY,
  seen_at timestamptz NOT NULL DEFAULT now(),
  info jsonb NOT NULL DEFAULT '{}'::jsonb
);
