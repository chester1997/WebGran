import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db", () => ({ db: {} }));

import { buildFlowFromAi, countUsefulBlocks, AI_FLOW_TYPES, FLOW_SYSTEM } from "@/lib/ai/flow-generator";
import { cleanDescription } from "@/lib/ai/product-description";
import { extractJson, pickModels, AUTO_MODEL } from "@/lib/ai/openrouter";
import { NODE_TYPES, graphChecklist } from "@/lib/flows/advanced-graph";

describe("Agente de IA: fluxo gerado", () => {
  const ai = {
    name: "VIP com recuperação",
    nodes: [
      { id: "n1", type: "mensagem", data: { items: [{ t: "texto", text: "Oi {nome}!" }], buttons: [{ label: "Mensal" }, { label: "Vitalício" }] } },
      { id: "n2", type: "pagamento", data: { value: 19.9, desc: "Mensal", timeout: 15 } },
      { id: "n3", type: "pagamento", data: { value: 0.5, desc: "Vitalício" } },
      { id: "n4", type: "grupo", data: { days: 30 } },
      { id: "n5", type: "espera", data: { n: 1, u: "horas" } },
      { id: "x", type: "video", data: { url: "http://x" } }, // mídia não é permitida
      { id: "start", type: "texto", data: { text: "id reservado" } },
    ],
    edges: [
      { from: "start", out: "out", to: "n1" },
      { from: "n1", out: "b0", to: "n2" },
      { from: "n1", out: "b1", to: "n3" },
      { from: "n2", out: "pago", to: "n4" },
      { from: "n2", out: "expirou", to: "n5" },
      { from: "n2", out: "inexistente", to: "n5" },
      { from: "n5", out: "out", to: "start" },
    ],
  };

  it("vira um grafo válido do editor, com Início, ligações e posições", () => {
    const { name, graph } = buildFlowFromAi(ai);
    expect(name).toBe("VIP com recuperação");
    expect(graph.nodes.filter((n) => n.type === "inicio")).toHaveLength(1);
    expect(graph.nodes.map((n) => n.id)).not.toContain("x");
    expect(graph.edges).toContainEqual({ from: "n1", out: "b1", to: "n3" });
    expect(graph.edges.some((e) => e.out === "inexistente" || e.to === "start")).toBe(false);
    // Colunas pela distância até o Início
    const x = (id: string) => graph.nodes.find((n) => n.id === id)!.x;
    expect(x("n1")).toBeLessThan(x("n2"));
    expect(x("n2")).toBeLessThan(x("n4"));
    // Pagamento abaixo do mínimo sobe para R$ 1,00 e a checklist obrigatória passa
    expect(graph.nodes.find((n) => n.id === "n3")!.data.value).toBe(1);
    expect(graphChecklist(graph).filter((c) => c.required).every((c) => c.ok)).toBe(true);
    expect(countUsefulBlocks(graph)).toBe(5);
  });

  it("liga o Início ao primeiro bloco quando a IA esquece", () => {
    const { graph, name } = buildFlowFromAi({ nodes: [{ id: "a", type: "texto", data: { text: "Oi" } }], edges: [] });
    expect(graph.edges).toContainEqual({ from: "start", out: "out", to: "a" });
    expect(name).toBe("Fluxo criado com IA");
  });

  it("o prompt só usa blocos que o editor conhece", () => {
    for (const t of AI_FLOW_TYPES) {
      expect(t in NODE_TYPES).toBe(true);
      expect(FLOW_SYSTEM).toContain(`- ${t}:`);
    }
  });
});

describe("Agente de IA: utilitários", () => {
  it("extrai JSON mesmo cercado por ``` ou texto", () => {
    expect(extractJson('Aqui está:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('ok {"b":[1,2]} fim')).toEqual({ b: [1, 2] });
    expect(extractJson("sem json")).toBeNull();
  });

  it("limpa a descrição (aspas, rótulo e markdown)", () => {
    expect(cleanDescription('Descrição: "**Acesso VIP** completo 🔥"')).toBe("Acesso VIP completo 🔥");
  });
});

describe("Agente de IA: só modelos gratuitos", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          data: [
            { id: "openai/gpt-4o", name: "GPT-4o", pricing: { prompt: "0.000005", completion: "0.00001" }, architecture: { input_modalities: ["text", "image"] } },
            { id: "meta-llama/llama-3.3-70b-instruct:free", name: "Llama 3.3", context_length: 128000, pricing: { prompt: "0", completion: "0" }, architecture: { input_modalities: ["text"] } },
            { id: "google/gemini-2.0-flash-exp:free", name: "Gemini Flash", context_length: 1000000, pricing: { prompt: "0", completion: "0" }, architecture: { input_modalities: ["text", "image"] } },
            { id: "openrouter/auto", name: "Auto", pricing: { prompt: "0", completion: "0" } },
          ],
        }),
      }))
    );
  });

  it("nunca escolhe modelo pago nem o roteador automático do OpenRouter", async () => {
    const text = await pickModels("text", AUTO_MODEL);
    expect(text).not.toContain("openai/gpt-4o");
    expect(text).not.toContain("openrouter/auto");
    expect(text.length).toBe(2);
    const vision = await pickModels("vision", AUTO_MODEL);
    expect(vision).toEqual(["google/gemini-2.0-flash-exp:free"]);
  });

  it("o modelo escolhido no admin vem primeiro, com os outros gratuitos de reserva", async () => {
    const order = await pickModels("text", "meta-llama/llama-3.3-70b-instruct:free");
    expect(order[0]).toBe("meta-llama/llama-3.3-70b-instruct:free");
    expect(order).toContain("google/gemini-2.0-flash-exp:free");
  });
});

describe("Agente de IA: erros explicados no admin", async () => {
  const { explainOpenRouterError } = await import("@/lib/ai/openrouter");
  it("traduz política de privacidade, limite e chave", () => {
    expect(explainOpenRouterError("HTTP 404: No endpoints found matching your data policy")).toMatch(/Privacy/);
    expect(explainOpenRouterError("HTTP 429: Rate limit exceeded: free-models-per-day")).toMatch(/Limite/);
    expect(explainOpenRouterError("HTTP 401: User not found")).toMatch(/chave/i);
    expect(explainOpenRouterError("x → resposta vazia (finish: length)")).toMatch(/vazio/);
    expect(explainOpenRouterError("algo novo")).toBeNull();
  });
});

describe("Agente de IA: sinopse", async () => {
  const { cleanTitle, DESCRIPTION_SYSTEM } = await import("@/lib/ai/product-description");
  it("tira LEG/DUB/COMPLETO/EP do título antes de pedir a sinopse", () => {
    expect(cleanTitle("A LOBA DEFEITUOSA DA ACADEMIA DE MAGIA - LEG")).toBe("A LOBA DEFEITUOSA DA ACADEMIA DE MAGIA");
    expect(cleanTitle("Meu Marido CEO (Dublado) Completo")).toBe("Meu Marido CEO");
    expect(cleanTitle("Amor em Seul EP 1-80")).toBe("Amor em Seul");
    expect(cleanTitle("Legião do Fogo")).toBe("Legião do Fogo");
  });
  it("o pedido é de sinopse da história, sem falar de entrega", () => {
    expect(DESCRIPTION_SYSTEM).toMatch(/SINOPSES/);
    expect(DESCRIPTION_SYSTEM).toMatch(/NÃO fale de entrega/);
  });
});
