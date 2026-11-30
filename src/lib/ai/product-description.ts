import { aiChat, type ChatMessage } from "./openrouter";

export type ProductKind = "telegram" | "external" | "product_video" | string;

const KIND_LABEL: Record<string, string> = {
  telegram: "acesso a um grupo ou canal fechado no Telegram",
  external: "acesso por um link externo",
  product_video: "vídeo(s) entregue(s) direto no Telegram",
};

export const DESCRIPTION_SYSTEM = [
  "Você é o assistente de vendas da WebGran, uma plataforma onde vendedores vendem produtos digitais",
  "(acesso a grupos/canais VIP do Telegram, links externos e vídeos) por um bot e um Mini App do Telegram.",
  "Escreva a descrição de um produto para a vitrine do Mini App, em português do Brasil.",
  "Regras: 2 a 4 frases curtas (máx. 450 caracteres), tom direto e persuasivo, pode usar até 2 emojis,",
  "fale do que o cliente recebe e por que vale a pena. Use o nome do produto e o que a imagem mostra.",
  "Não invente preço, prazo, quantidade de conteúdo, garantia ou promessas que não foram informadas.",
  "Não use markdown, títulos, aspas nem hashtags. Responda SÓ com o texto da descrição.",
].join(" ");

/** Baixa a imagem (só https, até 4 MB) e manda como data URL; se não der, manda o link. */
async function imageForModel(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:image/")) return url.length < 6_000_000 ? url : null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  try {
    const res = await fetch(parsed.toString(), { signal: AbortSignal.timeout(10_000) });
    const type = res.headers.get("content-type") || "";
    if (!res.ok || !type.startsWith("image/")) return parsed.toString();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) return parsed.toString();
    return `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return parsed.toString();
  }
}

export function cleanDescription(text: string) {
  return text
    .replace(/^```[\w]*\s*|```$/g, "")
    .replace(/^\s*(descrição|description)\s*:\s*/i, "")
    .replace(/^["“”']+|["“”']+$/g, "")
    .replace(/\*\*|__|#+\s/g, "")
    .trim()
    .slice(0, 1000);
}

export async function generateProductDescription(input: {
  title: string;
  kind?: ProductKind;
  imageUrl?: string | null;
  current?: string | null;
}): Promise<string> {
  const title = String(input.title || "").trim().slice(0, 120);
  if (!title) throw new Error("Escreva o nome do produto antes de gerar a descrição.");

  const kindText = KIND_LABEL[String(input.kind || "")] || "produto digital";
  const current = String(input.current || "").trim().slice(0, 600);
  const prompt = [
    `Nome do produto: ${title}`,
    `Tipo de entrega: ${kindText}`,
    current ? `Rascunho do vendedor (melhore mantendo as informações): ${current}` : "",
    "Escreva a descrição.",
  ]
    .filter(Boolean)
    .join("\n");

  const image = await imageForModel(String(input.imageUrl || ""));
  const messages: ChatMessage[] = [{ role: "system", content: DESCRIPTION_SYSTEM }];

  if (image) {
    try {
      const r = await aiChat({
        kind: "vision",
        maxTokens: 1200,
        budgetMs: 35_000,
        messages: [
          ...messages,
          {
            role: "user",
            content: [
              { type: "text", text: `${prompt}\nA imagem anexada é a capa do produto: observe o que ela mostra e use na descrição.` },
              { type: "image_url", image_url: { url: image } },
            ],
          },
        ],
      });
      const out = cleanDescription(r.text);
      if (out) return out;
    } catch (err) {
      // Sem modelo de imagem livre agora: segue só com o nome.
      if (/Chave do OpenRouter|não está configurada/.test((err as Error)?.message || "")) throw err;
    }
  }

  const r = await aiChat({ kind: "text", maxTokens: 1200, budgetMs: 20_000, messages: [...messages, { role: "user", content: prompt }] });
  const out = cleanDescription(r.text);
  if (!out) throw new Error("A IA não conseguiu escrever agora. Tente de novo.");
  return out;
}
