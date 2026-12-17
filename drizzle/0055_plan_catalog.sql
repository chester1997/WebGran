-- Aba "Start e Pro" do admin: planos criados pelo painel, cupons e dias de cortesia.
-- Não apaga nada: leva o Start e o Pro, com os preços de hoje, para a tabela nova.

CREATE TABLE IF NOT EXISTS plan_catalog (
  id text PRIMARY KEY CHECK (id NOT IN ('free', 'pending')),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_cents integer NOT NULL CHECK (price_cents >= 50), -- mínimo do Pix na PushinPay
  days integer NOT NULL DEFAULT 30 CHECK (days BETWEEN 1 AND 3650),
  features jsonb NOT NULL DEFAULT '[]'::jsonb,            -- tracking, links, webhooks, videos, flows
  active boolean NOT NULL DEFAULT true,                   -- à venda
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO plan_catalog (id, name, description, price_cents, features)
SELECT v.id, v.name, v.description, COALESCE((p.prices ->> v.id)::integer, v.price), v.features
FROM (VALUES
  ('start', 'Start', 'Valor fixo para quem já vende todo dia.', 25000, '[]'::jsonb),
  ('pro', 'Pro', 'A plataforma completa para escalar suas vendas.', 35000, '["tracking","links","webhooks","videos","flows"]'::jsonb)
) AS v(id, name, description, price, features)
LEFT JOIN (SELECT value::jsonb AS prices FROM system_settings WHERE key = 'plan_prices') p ON true
ON CONFLICT (id) DO NOTHING;

-- Os planos deixam de ser só Start e Pro
ALTER TABLE seller_plans DROP CONSTRAINT IF EXISTS seller_plans_plan_check;
ALTER TABLE seller_plan_payments DROP CONSTRAINT IF EXISTS seller_plan_payments_plan_check;

CREATE TABLE IF NOT EXISTS plan_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,                        -- sempre em maiúsculas
  kind text NOT NULL CHECK (kind IN ('percent', 'fixed')),
  value integer NOT NULL CHECK (value > 0),         -- % ou centavos
  plans jsonb NOT NULL DEFAULT '[]'::jsonb,         -- vazio = todos os planos
  cycles integer CHECK (cycles > 0),                -- em quantos pagamentos vale; vazio = em todos
  max_uses integer CHECK (max_uses > 0),            -- quantos vendedores podem usar; vazio = sem limite
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- O que foi comprado em cada Pix
ALTER TABLE seller_plan_payments ADD COLUMN IF NOT EXISTS days integer NOT NULL DEFAULT 30;
ALTER TABLE seller_plan_payments ADD COLUMN IF NOT EXISTS coupon_id uuid REFERENCES plan_coupons(id);
ALTER TABLE seller_plan_payments ADD COLUMN IF NOT EXISTS coupon_cents integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS seller_plan_payments_coupon_idx ON seller_plan_payments(coupon_id) WHERE coupon_id IS NOT NULL;

-- Dias dados de cortesia pelo admin (com o estado anterior, para poder desfazer)
CREATE TABLE IF NOT EXISTS plan_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan text NOT NULL,
  days integer NOT NULL,
  prev_plan text,
  prev_start timestamptz,
  prev_end timestamptz,
  new_end timestamptz NOT NULL,
  undone_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plan_grants_user_idx ON plan_grants(user_id, created_at);
