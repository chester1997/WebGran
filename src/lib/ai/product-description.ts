import { aiChat, type ChatMessage } from "./openrouter";

export type ProductKind = "telegram" | "external" | "product_video" | string;

export const DESCRIPTION_SYSTEM = [
  "Você escreve SINOPSES de séries, novelas curtas (doramas, minisséries verticais), filmes e cursos vendidos na WebGran.",
  "Escreva em português do Brasil a sinopse da HISTÓRIA a partir do título e da capa: quem é a protagonista ou o protagonista,",
  "o conflito, o que está em jogo e um gancho de suspense no final, como a sinopse de um streaming.",
  "Se você conhece essa obra (pelo título em português ou original), baseie-se no enredo real. Se não conhece,",
  "crie uma sinopse coerente com o título e com o que a capa mostra (personagens, cenário, clima, gênero), sem citar a capa.",
  "Regras: 3 a 5 frases (máx. 550 caracteres), envolvente, no presente, no máximo 1 emoji no final.",
  "NÃO fale de entrega, Telegram, app, vídeos, preço, acesso, \"vale a pena\" nem \"conteúdo\": só a história.",
  "Não repita o título inteiro em maiúsculas. Sem markdown, títulos, aspas ou hashtags. Responda SÓ com a sinopse.",
].join(" ");

/** Tira do título marcas de versão (LEG, DUB, COMPLETO, EP 1-80...) que não fazem parte do nome da obra. */
export function cleanTitle(title: string) {
  return title
    .replace(/\s*[-–|•]?\s*\(?\b(leg(endado)?|dub(lado)?|completo|completa|full|hd|4k|ep(s|is[oó]dios?)?\.?\s*\d+(\s*[-a]\s*\d+)?)\b\)?/gi, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s\-–|•]+$/g, "")
    .trim();
}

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

  const work = cleanTitle(title) || title;
  const current = String(input.current || "").trim().slice(0, 600);
  const prompt = [
    `Título da obra: ${work}`,
    current ? `Anotações do vendedor sobre a história (use o que for enredo e ignore o que for venda): ${current}` : "",
    "Escreva a sinopse.",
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
              { type: "text", text: `${prompt}\nA imagem anexada é a capa: observe personagens, cenário, roupas, clima e gênero e use isso para enriquecer a história.` },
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
