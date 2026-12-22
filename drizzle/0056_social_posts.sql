-- Automações → Redes sociais: perfis do X, Instagram e TikTok conectados pela loja e posts de imagem agendados.
-- Só cria tabelas novas: não mexe em nada que já existe.

CREATE TABLE IF NOT EXISTS social_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  network text NOT NULL CHECK (network IN ('x', 'instagram', 'tiktok')),
  external_id text NOT NULL,                 -- id do perfil na rede
  name text NOT NULL DEFAULT '',             -- @ do perfil
  avatar_url text,
  access_enc text NOT NULL,                  -- tokens sempre criptografados
  refresh_enc text,
  expires_at timestamptz,
  refresh_expires_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired')),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, network)
);

CREATE TABLE IF NOT EXISTS social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,     -- endereços das imagens (JPEG), de 1 a 4
  caption text NOT NULL DEFAULT '',
  networks jsonb NOT NULL DEFAULT '[]'::jsonb,   -- ["x", "instagram", "tiktok"]
  run_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'done', 'partial', 'failed', 'canceled')),
  results jsonb NOT NULL DEFAULT '{}'::jsonb,    -- por rede: { status, url, error }
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_posts_due_idx ON social_posts (run_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS social_posts_store_idx ON social_posts (store_id, run_at DESC);
