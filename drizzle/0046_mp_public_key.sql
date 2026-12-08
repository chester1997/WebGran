-- Cartão de crédito (fase de testes: só a conta proprietária).
-- Chave pública do Mercado Pago do vendedor, devolvida pelo OAuth. É ela que o formulário
-- de cartão do Mercado Pago (no navegador) usa para gerar o token do cartão.
-- A chave pública não é segredo; o token de acesso continua cifrado em access_token_encrypted.

ALTER TABLE seller_payment_connections ADD COLUMN IF NOT EXISTS public_key text;
