# Motor do Repost (24 horas)

O painel (Vercel) só guarda as regras e conecta a conta. Quem fica **ligado o tempo todo**,
escutando os canais de origem e repostando, é este motor. Ele precisa rodar num servidor que
não desliga (Railway, Render, Fly.io, uma VPS…).

## 1. Banco
Rode `drizzle/0053_repost.sql` e `drizzle/0054_repost_api_keys.sql` no Neon.

## 2. Chave da plataforma no Telegram (uma vez só)
1. Entre em https://my.telegram.org com um número seu.
2. **API development tools** → crie um app (nome e descrição quaisquer).
3. Guarde o **api_id** e o **api_hash**.

Cada vendedor salva o próprio api_id e api_hash na aba **Automações → Repost** (o api_hash fica criptografado).
Opcional: colocar também na Vercel e no motor como reserva para quem ainda não salvou:

| Variável | Valor |
|---|---|
| `TELEGRAM_API_ID` | o api_id |
| `TELEGRAM_API_HASH` | o api_hash |

## 3. Segurança: usuário restrito e chave própria
O motor não usa o acesso total ao banco nem o `NEXTAUTH_SECRET`:

1. **Senha do usuário do banco** e **chave de criptografia**: gere dois valores aleatórios no PowerShell
   (rode duas vezes, um para cada):
   ```powershell
   -join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | ForEach-Object {[char]$_})
   ```
2. No Neon (SQL Editor), rode `workers/repost/neon-role.sql` trocando `TROQUE_ESTA_SENHA` pela 1ª senha.
3. Monte a `DATABASE_URL` do motor: copie a da Vercel e troque o usuário e a senha
   (`postgresql://neondb_owner:SENHA@...` → `postgresql://repost_worker:SENHA_NOVA@...`).
4. Na **Vercel**, crie `REPOST_ENCRYPTION_KEY` = a 2ª senha e faça **Redeploy**.

## 4. Servidor do motor (Railway)
1. Novo projeto → **Deploy from GitHub repo** → este repositório (o `railway.json` já diz o que rodar).
2. **Variables**:
   - `DATABASE_URL` = a do usuário `repost_worker` (passo 3.3)
   - `REPOST_ENCRYPTION_KEY` = a mesma da Vercel
3. Uma réplica só (com 2, os posts sairiam duplicados).

Quando ele sobe, a página **Automações → Repost** mostra **Motor ligado**.

## Como ele trabalha
- A cada 30 s lê as regras ligadas; a cada 20 s confere cada origem e também reage na hora a post novo.
- Guarda o último post tratado de cada regra: se cair, ao voltar recupera o que saiu no meio tempo.
- Copia sem "encaminhado de", reaproveitando o arquivo. Canal com conteúdo protegido: baixa e reenvia (até 1,5 GB).
- Respeita os limites do Telegram (espera quando o Telegram pede).
