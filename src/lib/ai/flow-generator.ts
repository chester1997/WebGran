import { aiChat, extractJson } from "./openrouter";
import { normalizeGraph, nodeOutputs, NODE_TYPES, type FlowGraph, type FlowNode, type NodeType } from "@/lib/flows/advanced-graph";

/**
 * Gera um Fluxo Avançado (blocos ligados) a partir do pedido do vendedor.
 * A IA devolve só blocos/ligações; aqui eles são validados (normalizeGraph), posicionados
 * em colunas e o bloco Início é sempre o "start". Mídias e grupos ficam para o vendedor escolher.
 */

/** Blocos que a IA pode usar (sem mídia: ela não tem arquivo para enviar). */
export const AI_FLOW_TYPES = ["mensagem", "botao", "texto", "digitando", "espera", "condicao", "ab", "input", "pagamento", "grupo", "nota"] as const;

export const FLOW_SYSTEM = `Você monta fluxos de venda para bots do Telegram na plataforma WebGran.
O vendedor vende produtos digitais (acesso a grupo/canal VIP, links, vídeos) e o bot conversa com o cliente depois do /start.
Responda SÓ com um JSON neste formato (sem texto antes ou depois):
{"name":"Nome curto do fluxo","nodes":[{"id":"n1","type":"...","data":{...}}],"edges":[{"from":"start","out":"out","to":"n1"}]}

O bloco inicial já existe com id "start" (type "inicio", saída "out"). NÃO o inclua em nodes; ligue a partir dele.
Tipos de bloco permitidos, os dados de cada um e as saídas ("out" das edges):
- mensagem: data {"items":[{"t":"texto","text":"..."},{"t":"delay","sec":3}],"buttons":[{"label":"Quero"},{"label":"Ver planos"}],"timeout":0}. Saídas: uma por botão "b0","b1",... na ordem; sem botões a saída é "out"; com "timeout">0 (minutos) existe também "sem" (não clicou).
- botao: data {"text":"Escolha 👇","buttons":[{"label":"Opção 1"}],"timeout":0}. Saídas iguais à mensagem.
- texto: data {"text":"..."}. Saída "out".
- digitando: data {"action":"digitando","sec":3}. Saída "out".
- espera: data {"n":10,"u":"minutos"} (u: segundos|minutos|horas|dias). Saída "out".
- condicao: data {"rules":[{"kind":"pagou","value":"nao"}]} (kind: horario com value "08:00" e value2 "18:00" | idioma | utm_source | utm_campaign | pagou com value "sim"/"nao"). Saídas "c0","c1",... por regra e "senao".
- ab: data {"variants":[{"name":"A","pct":50},{"name":"B","pct":50}]}. Saídas "a","b",...
- input: data {"text":"Qual seu e-mail?","kind":"email","wait":5,"u":"minutos","var":"email"} (kind: texto|numero|email|telefone). Saídas "resp" e "sem".
- pagamento: data {"value":19.9,"desc":"VIP mensal","saleType":"principal","timeout":15,"msg":"Pague o Pix abaixo 👇"} (saleType: principal|upsell|downsell|bump|remarketing; timeout em minutos; value em reais, mínimo 1). Saídas "pago" e "expirou".
- grupo: data {"days":30} (entrega o acesso ao grupo VIP; o vendedor escolhe o grupo depois; days 0 = vitalício). Saídas "out" e "expirado".
- nota: data {"text":"lembrete para o vendedor"}. Sem saídas.

Regras:
- Textos em português do Brasil, curtos, com emojis moderados. Use {nome} para o primeiro nome do cliente quando fizer sentido.
- Cada saída liga a no máximo um bloco. Não deixe blocos soltos. Ids curtos e únicos (n1, n2...).
- Venda: depois do "pago" do pagamento, entregue (grupo) e agradeça. No "expirou", faça recuperação (espera + mensagem com nova chance/desconto, se o vendedor pedir).
- Use só os valores, planos e preços que o vendedor informou; se ele não informou preço, use 19.9 e coloque uma nota pedindo para ajustar.
- No máximo 30 blocos.`;

interface RawFlow {
  name?: unknown;
  nodes?: unknown;
  edges?: unknown;
}

const COL_W = 340;
const ROW_H = 190;

/** Posiciona os blocos em colunas pela distância até o Início (o editor usa x/y). */
export function layoutGraph(g: FlowGraph): FlowGraph {
  const depth = new Map<string, number>();
  const start = g.nodes.find((n) => n.type === "inicio");
  if (start) {
    depth.set(start.id, 0);
    const queue = [start.id];
    while (queue.length) {
      const id = queue.shift()!;
      const d = depth.get(id)!;
      for (const e of g.edges.filter((x) => x.from === id)) {
        if (!depth.has(e.to)) {
          depth.set(e.to, d + 1);
          queue.push(e.to);
        }
      }
    }
  }
  const maxDepth = Math.max(0, ...depth.values());
  const rows = new Map<number, number>();
  const nodes: FlowNode[] = g.nodes.map((n) => {
    const col = depth.has(n.id) ? depth.get(n.id)! : maxDepth + 1;
    const row = rows.get(col) ?? 0;
    rows.set(col, row + 1);
    return { ...n, x: 60 + col * COL_W, y: 120 + row * ROW_H };
  });
  return { ...g, nodes };
}

/** Converte a resposta da IA em um grafo válido do editor. */
export function buildFlowFromAi(raw: RawFlow): { name: string; graph: FlowGraph } {
  const allowed = new Set<string>(AI_FLOW_TYPES);
  const nodesIn = Array.isArray(raw.nodes) ? raw.nodes : [];
  const nodes = nodesIn
    .filter((n): n is Record<string, unknown> => !!n && typeof n === "object")
    .filter((n) => allowed.has(String(n.type)) && typeof n.id === "string" && n.id !== "start")
    .slice(0, 60)
    .map((n) => {
      const data = (n.data && typeof n.data === "object" ? { ...(n.data as Record<string, unknown>) } : {}) as Record<string, unknown>;
      // Listas vão como texto JSON nos campos "json" do editor
      for (const k of ["items", "buttons", "rules", "variants"]) if (Array.isArray(data[k])) data[k] = JSON.stringify(data[k]);
      return { id: String(n.id).slice(0, 40), type: n.type as NodeType, x: 0, y: 0, data };
    });
  const start = { id: "start", type: "inicio" as NodeType, x: 60, y: 240, data: { ignoreRepeat: 0 } };
  const edges = Array.isArray(raw.edges) ? raw.edges : [];
  const graph = normalizeGraph({ version: 1, nodes: [start, ...nodes], edges });

  // Se a IA esqueceu de ligar o Início, liga ao primeiro bloco.
  const first = graph.nodes.find((n) => n.type !== "inicio" && n.type !== "nota");
  if (first && !graph.edges.some((e) => e.from === "start")) graph.edges.unshift({ from: "start", out: "out", to: first.id });

  // Pagamentos abaixo do mínimo ficam com R$ 1,00 (o vendedor ajusta).
  for (const n of graph.nodes) if (n.type === "pagamento" && Number(n.data.value) < 1) n.data.value = 1;

  const name = (typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : "Fluxo criado com IA").slice(0, 40);
  return { name, graph: layoutGraph(graph) };
}

export function countUsefulBlocks(g: FlowGraph) {
  return g.nodes.filter((n) => n.type !== "inicio" && n.type !== "nota").length;
}

export async function generateFlowFromBrief(brief: string): Promise<{ name: string; graph: FlowGraph }> {
  const text = String(brief || "").trim();
  if (text.length < 15) throw new Error("Conte com mais detalhes o que o fluxo deve fazer.");
  const prompt = `Pedido do vendedor:\n"""${text.slice(0, 3000)}"""\nMonte o fluxo.`;

  let lastErr = "";
  const deadline = Date.now() + 55_000;
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = deadline - Date.now();
    if (left < 10_000) break;
    const r = await aiChat({
      kind: "text",
      maxTokens: 4000,
      temperature: attempt ? 0.3 : 0.6,
      budgetMs: Math.min(left, 45_000),
      messages: [
        { role: "system", content: FLOW_SYSTEM },
        { role: "user", content: prompt },
      ],
    });
    const raw = extractJson<RawFlow>(r.text);
    if (!raw) {
      lastErr = "resposta sem JSON";
      continue;
    }
    const built = buildFlowFromAi(raw);
    if (countUsefulBlocks(built.graph) >= 2) return built;
    lastErr = "poucos blocos";
  }
  console.warn("[ai] Fluxo não gerado:", lastErr);
  throw new Error("A IA não conseguiu montar o fluxo agora. Tente de novo ou descreva com mais detalhes.");
}

// Usado nos testes para garantir que o prompt não cita um tipo que o editor não conhece.
export const _knownTypes = () => AI_FLOW_TYPES.every((t) => t in NODE_TYPES) && typeof nodeOutputs === "function";
