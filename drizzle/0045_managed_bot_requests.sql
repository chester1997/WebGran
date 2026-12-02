-- Criar bot pelo Telegram (Managed Bots, Bot API 9.6): cada pedido liga o vendedor
-- (loja) ao usuário do Telegram que cria o bot pelo Mini App do bot da plataforma.
-- O token do bot criado fica só aqui (cifrado) até o vendedor concluir o cadastro.

CREATE TABLE IF NOT EXISTS managed_bot_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id integer NOT NULL,
  telegram_user_id text,
  status text NOT NULL DEFAULT 'pending', -- pending | created | connected
  bot_tg_id text,
  bot_username text,
  bot_name text,
  token_enc text,
  connected_bot_id uuid REFERENCES telegram_bots(id) ON DELETE SET NULL,
  expires_at timestamp NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS managed_bot_requests_tg_user_idx ON managed_bot_requests (telegram_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS managed_bot_requests_store_idx ON managed_bot_requests (store_id, created_at DESC);
