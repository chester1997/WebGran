-- Formas de pagamento por gateway: o vendedor liga ou desliga o cartão de crédito no Mercado Pago.
-- Pix fica sempre ativo. O cartão começa desligado (o vendedor ativa em Gateways).
ALTER TABLE seller_payment_connections ADD COLUMN IF NOT EXISTS card_enabled boolean NOT NULL DEFAULT false;
