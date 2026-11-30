-- "Loja geral" deixa de existir para produtos de bot: loja é loja (Loja Web), bot é bot.
-- Todo produto de bot com catalog_scope = STORE_GENERAL vira BOT_GENERAL e passa a aparecer
-- no Mini App de todos os bots ativos da loja (mesma regra do botão "Bot geral").
-- Produtos da Loja Web (status 'web_*') NÃO mudam: eles continuam sendo da Loja Web.

BEGIN;

CREATE TEMP TABLE sg_products ON COMMIT DROP AS
SELECT id, store_id, delivery_type, delivery_value
FROM products
WHERE catalog_scope = 'STORE_GENERAL'
  AND status NOT LIKE 'web\_%';

UPDATE products p
SET catalog_scope = 'BOT_GENERAL', bot_id = NULL
FROM sg_products s
WHERE p.id = s.id;

-- Visibilidade em cada bot ativo. Entrega em grupo/canal só entrega se o bot for admin
-- com permissão de convidar (igual a ProductVisibilityService.checkBotDeliveryCapability).
INSERT INTO product_bot_visibility (store_id, product_id, bot_id, is_owner, can_deliver, delivery_block_reason)
SELECT s.store_id, s.id, b.id, false,
       CASE WHEN g.needs_chat AND NOT g.ok THEN false ELSE true END,
       CASE WHEN g.needs_chat AND NOT g.ok
            THEN 'Bot não possui permissão de administrador para convidar usuários no canal/grupo do Telegram.'
            ELSE NULL END
FROM sg_products s
JOIN telegram_bots b ON b.store_id = s.store_id AND b.status = 'active'
CROSS JOIN LATERAL (
  SELECT
    (s.delivery_type IN ('telegram', 'TELEGRAM_CHAT')
      AND coalesce(trim(s.delivery_value), '') <> ''
      AND trim(s.delivery_value) NOT LIKE 'http://%'
      AND trim(s.delivery_value) NOT LIKE 'https://%') AS needs_chat,
    EXISTS (
      SELECT 1 FROM telegram_bot_chats c
      WHERE c.store_id = s.store_id AND c.bot_id = b.id
        AND c.telegram_chat_id = trim(s.delivery_value)
        AND c.is_active = true
        AND c.bot_status IN ('administrator', 'creator')
        AND c.can_invite_users = true
    ) AS ok
) g
ON CONFLICT (product_id, bot_id) DO NOTHING;

COMMIT;
