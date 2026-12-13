-- Repost: cada vendedor salva o api_id e o api_hash do próprio app do Telegram (my.telegram.org).
-- O api_hash fica criptografado. O número passa a ser preenchido só no login.
ALTER TABLE repost_accounts ADD COLUMN IF NOT EXISTS api_id integer;
ALTER TABLE repost_accounts ADD COLUMN IF NOT EXISTS api_hash_enc text;
ALTER TABLE repost_accounts ALTER COLUMN phone DROP NOT NULL;
