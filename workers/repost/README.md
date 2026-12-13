# Motor do Repost (24 horas)

O painel (Vercel) só guarda as regras e conecta a conta. Quem fica **ligado o tempo todo**,
escutando os canais de origem e repostando, é este motor. Ele precisa rodar num servidor que
não desliga (Railway, Render, Fly.io, uma VPS…).

## 1. Banco
Rode `drizzle/0053_repost.sql` no Neon (só cria tabelas novas).

## 2. Chave da plataforma no Telegram (uma vez só)
1. Entre em https://my.telegram.org com um número seu.
2. **API development tools** → crie um app (nome e descrição quaisquer).
3. Guarde o **api_id** e o **api_hash**.

Coloque na **Vercel** (Settings → Environment Variables) e no servidor do motor:

| Variável | Valor |
|---|---|
| `TELEGRAM_API_ID` | o api_id |
| `TELEGRAM_API_HASH` | o api_hash |

## 3. Servidor do motor (ex.: Railway)
1. Novo projeto → **Deploy from GitHub repo** → este repositório.
2. **Variables**: `DATABASE_URL`, `NEXTAUTH_SECRET` (os mesmos da Vercel), `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`.
3. **Settings → Build**: deixe o comando de build vazio (não precisa do `next build`).
4. **Settings → Deploy → Start command**: `npm run repost-worker`
5. Uma instância só (não escale para 2: os posts sairiam duplicados).

Quando ele sobe, a página **Automações → Repost** mostra **Motor ligado**.

## Como ele trabalha
- A cada 30 s lê as regras ligadas; a cada 20 s confere cada origem e também reage na hora a post novo.
- Guarda o último post tratado de cada regra: se cair, ao voltar recupera o que saiu no meio tempo.
- Copia sem "encaminhado de", reaproveitando o arquivo. Canal com conteúdo protegido: baixa e reenvia (até 1,5 GB).
- Respeita os limites do Telegram (espera quando o Telegram pede).
