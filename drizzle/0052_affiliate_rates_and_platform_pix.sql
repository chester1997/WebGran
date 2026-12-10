-- Taxas de indicação por pessoa, descontos nos planos e mensalidades pela PushinPay.
-- Só acrescenta; não apaga nem altera dados que já existem.

-- Taxas combinadas com cada indicador (vazio = padrão: ganha R$ 0,10 e o indicado paga R$ 0,45)
CREATE TABLE IF NOT EXISTS affiliate_rates (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  commission_cents integer CHECK (commission_cents >= 0),
  referred_fee_cents integer CHECK (referred_fee_cents >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- R$ 50 de abatimento no próximo plano de quem indicou (uma vez por indicado que assina)
CREATE TABLE IF NOT EXISTS affiliate_plan_credits (
  referred_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  affiliate_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS affiliate_plan_credits_affiliate_idx ON affiliate_plan_credits(affiliate_id);

-- Quanto foi abatido em cada pagamento de plano
ALTER TABLE seller_plan_payments ADD COLUMN IF NOT EXISTS discount_cents integer NOT NULL DEFAULT 0; -- R$ 30 do indicado
ALTER TABLE seller_plan_payments ADD COLUMN IF NOT EXISTS credit_cents integer NOT NULL DEFAULT 0;   -- R$ 50 do indicador

-- Pix dos planos da Biblioteca de Vídeos (PushinPay)
CREATE TABLE IF NOT EXISTS video_plan_payments (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES video_library_plans(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL,
  payment_id text NOT NULL UNIQUE,
  pix_code text NOT NULL,
  status text NOT NULL DEFAULT 'pending', -- pending | paid
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS video_plan_payments_user_idx ON video_plan_payments(user_id, created_at);
