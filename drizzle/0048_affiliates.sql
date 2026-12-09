-- Programa de indicação (afiliados)
-- Quem indica ganha R$ 0,10 por venda aprovada do indicado; o indicado paga R$ 0,45 de taxa (no lugar de R$ 0,50).
-- Os créditos ficam só no painel; o saque (mínimo R$ 100) é pago manualmente via PIX pelo admin, com comprovante.

ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code_used text;
CREATE INDEX IF NOT EXISTS users_referred_by_idx ON users(referred_by);

CREATE TABLE IF NOT EXISTS affiliate_codes (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id uuid NOT NULL UNIQUE,
  amount_cents integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS affiliate_commissions_affiliate_idx ON affiliate_commissions(affiliate_id, created_at);

CREATE TABLE IF NOT EXISTS affiliate_payout_accounts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pix_key_type text NOT NULL,
  pix_key text NOT NULL,
  holder_name text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL,
  pix_key_type text NOT NULL,
  pix_key text NOT NULL,
  holder_name text NOT NULL,
  status text NOT NULL DEFAULT 'pending', -- 'pending' | 'paid' | 'rejected'
  receipt_url text,
  admin_note text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS affiliate_withdrawals_affiliate_idx ON affiliate_withdrawals(affiliate_id, requested_at);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_withdrawals_one_pending ON affiliate_withdrawals(affiliate_id) WHERE status = 'pending';
