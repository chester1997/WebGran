-- Assinatura da plataforma: Free (taxa por venda), Start e Pro (mensais).
-- Só cria tabelas novas; não mexe em nada que já existe.

CREATE TABLE IF NOT EXISTS seller_plans (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('pending', 'free', 'start', 'pro')), -- pending: conta nova que ainda não escolheu
  period_start timestamptz,
  period_end timestamptz,   -- vazio no Free; venceu = volta para o Free
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS seller_plan_payments (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('start', 'pro')),
  amount_cents integer NOT NULL,
  payment_id text NOT NULL UNIQUE, -- id da cobrança na SyncPay
  pix_code text NOT NULL,
  status text NOT NULL DEFAULT 'pending', -- pending | paid
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS seller_plan_payments_user_idx ON seller_plan_payments(user_id, created_at);
