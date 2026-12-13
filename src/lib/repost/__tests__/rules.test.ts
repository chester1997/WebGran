import { describe, expect, it } from "vitest";
import { applyCaption, isExcluded, normalizeOptions, previewRules } from "../rules";

const o = (x: Record<string, unknown>) => normalizeOptions(x);

describe("repost: regras de legenda", () => {
  it("pula o post com qualquer termo (any) ou só com todos (all)", () => {
    expect(isExcluded(o({ excludeTerms: ["PIX", "COMPRE NO"] }), "Pague no pix agora")).toBe("PIX");
    expect(isExcluded(o({ excludeTerms: ["PIX", "COMPRE NO"], excludeMode: "all" }), "Pague no pix")).toBeNull();
    expect(isExcluded(o({ excludeTerms: [] }), "qualquer")).toBeNull();
  });

  it("troca textos, links e @, inclusive link escondido", () => {
    const html = 'Veja <a href="https://t.me/velho">aqui</a> e https://site.com com @mentora';
    const out = applyCaption(o({ allLinksTo: "https://t.me/novo", allMentionsTo: "@meucanal" }), html);
    expect(out).toContain('href="https://t.me/novo"');
    expect(out).toContain("e https://t.me/novo com @meucanal");
    expect(applyCaption(o({ replacements: [{ from: "chave@pix.com", to: "minha@pix.com" }] }), "Pix: chave@pix.com")).toBe("Pix: minha@pix.com");
  });

  it("apaga linhas e aplica a mensagem padrão", () => {
    const out = applyCaption(o({ removeLines: ["suporte"], footerMode: "append", footerText: "Entre no VIP" }), "Título\nFale com o suporte\nFim");
    expect(out).toBe("Título\nFim\n\nEntre no VIP");
    expect(applyCaption(o({ footerMode: "replace", footerText: "Só isso" }), "qualquer")).toBe("Só isso");
    expect(applyCaption(o({ footerMode: "prepend", footerText: "Novo" }), "")).toBe("Novo");
  });

  it("o teste do painel mostra pulado ou o resultado em texto", () => {
    expect(previewRules(o({ excludeTerms: ["pix"] }), "compre no PIX").skipped).toBe("pix");
    expect(previewRules(o({ replacements: [{ from: "<velho>", to: "novo" }] }), "a <velho> b").result).toBe("a novo b");
  });
});
