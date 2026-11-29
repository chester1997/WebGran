-- Carrinho separado por bot: cada bot da loja tem o seu carrinho para o mesmo cliente.
-- Carrinhos que já existem ficam sem bot (bot_id vazio) e não aparecem mais nos bots.
ALTER TABLE "carts" ADD COLUMN IF NOT EXISTS "bot_id" uuid REFERENCES "telegram_bots"("id") ON DELETE CASCADE;

DROP INDEX IF EXISTS "carts_store_customer_uidx";
CREATE UNIQUE INDEX IF NOT EXISTS "carts_store_customer_bot_uidx"
  ON "carts" ("store_id", "customer_id", "bot_id") NULLS NOT DISTINCT;
