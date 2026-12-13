-- Usuário do banco só para o motor do Repost (Railway).
-- Ele enxerga APENAS as tabelas do Repost: nada de pedidos, clientes, tokens de bots etc.
--
-- Antes de rodar: troque TROQUE_ESTA_SENHA por uma senha forte (gere com o comando do README).
-- Rode uma vez no SQL Editor do Neon.

CREATE ROLE repost_worker WITH LOGIN PASSWORD 'TROQUE_ESTA_SENHA';

GRANT CONNECT ON DATABASE neondb TO repost_worker;
GRANT USAGE ON SCHEMA public TO repost_worker;

-- Contas: lê a sessão e marca como expirada quando o Telegram encerra
GRANT SELECT, UPDATE ON repost_accounts TO repost_worker;
-- Regras: lê e atualiza o progresso (último post, contadores, erro)
GRANT SELECT, UPDATE ON repost_rules TO repost_worker;
-- Histórico: grava cada envio e apaga os antigos (14 dias)
GRANT SELECT, INSERT, DELETE ON repost_logs TO repost_worker;
-- Sinal de vida do motor
GRANT SELECT, INSERT, UPDATE ON repost_worker_heartbeat TO repost_worker;
