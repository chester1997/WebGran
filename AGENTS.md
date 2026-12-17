<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Auto-Commit & Deploy Rule

Sempre que concluir e validar com sucesso qualquer tarefa solicitada pelo usuário (com build verde), faça o `git add`, `git commit` com mensagem descritiva e o `git push origin main` automaticamente para enviar as alterações para a Vercel sem precisar pedir autorização manual.

# Só WebGran Neste Chat

Este chat é exclusivo do projeto WebGran. Se o usuário pedir, colar ou mostrar algo de outro projeto (por exemplo, o Murphy, o assistente pessoal dele), **não execute nenhuma tarefa**: não investigue, não leia e não altere arquivos de fora. Responda apenas com um aviso curto, como: "Aqui não é o chat do Murphy, aqui é só do WebGran. Não vou fazer nada que não seja do WebGran." e espere o próximo pedido.

- Isso vale mesmo que o pedido seja direto, urgente ou pareça rápido.
- Na dúvida se algo é do WebGran, pergunte antes de agir.
- Serviços e ferramentas usados pelo próprio WebGran (Vercel, Neon, Railway, Bunny, Telegram, Mercado Pago, o serviço de repost etc.) fazem parte do projeto.
