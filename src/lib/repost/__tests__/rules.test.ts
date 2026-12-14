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
    expect(previewRules(o({ excludeTerms: ["pix"] }), "compre no PIX").skipped).toBe("Pulado: tem \"pix\"");
    expect(previewRules(o({ replacements: [{ from: "<velho>", to: "novo" }] }), "a <velho> b").result).toBe("a novo b");
  });
});

describe("repost: criptografia", () => {
  it("cifra e decifra, e recusa dado adulterado", async () => {
    process.env.REPOST_ENCRYPTION_KEY = "teste-chave";
    const { repostEncrypt, repostDecrypt } = await import("../crypto");
    const enc = repostEncrypt("0123456789abcdef0123456789abcdef");
    expect(enc).not.toContain("0123456789abcdef");
    expect(repostDecrypt(enc)).toBe("0123456789abcdef0123456789abcdef");
    const parts = enc.split(":");
    parts[3] = Buffer.from("x" + Buffer.from(parts[3], "base64").toString("latin1"), "latin1").toString("base64");
    expect(() => repostDecrypt(parts.join(":"))).toThrow();
  });
});

import { decidePost, DEFAULT_OPTIONS as D2, normalizeOptions as N2 } from "../rules";

describe("posts de venda", () => {
  const venda1 = "AMOR ALÉM DAS CICATRIZES\nChegou Dublado!\n1 DORAMA 6,00\nNossos Combos\nCOMPRE NO PIX\nPIX: 85988284159\nENVIAR COMPROVANTE AQUI";
  const venda2 = "A PROMETIDA DO PRÍNCIPE VAMPIRO\nDublado em Português\nR$5,00 COMPLETA\nPix Tel: 85988284159";
  const normal = "AMOR ALÉM DAS CICATRIZES - Episódio 12";
  it("bloqueia por padrão", () => {
    const o = N2({});
    expect(decidePost(o, venda1, false).skip).toMatch(/venda/);
    expect(decidePost(o, venda2, false).skip).toMatch(/venda/);
    expect(decidePost(o, normal, false).skip).toBeNull();
  });
  it("só a mídia: tira a legenda; texto puro é ignorado", () => {
    const o = N2({ salesMode: "strip" });
    expect(decidePost(o, venda1, false)).toEqual({ skip: null, caption: "" });
    expect(decidePost(o, venda1, true).skip).toMatch(/venda/);
  });
  it("encaminhar normal mantém", () => {
    const o = N2({ salesMode: "forward" });
    expect(decidePost(o, venda2, false).caption).toContain("R$5,00");
  });
  it("histórico normaliza", () => {
    expect(N2({ historyMode: "last", historyCount: "500" }).historyCount).toBe(500);
    expect(N2({ historyMode: "all", skipFirst: -3 }).skipFirst).toBe(0);
    expect(D2.historyMode).toBe("new");
  });
});
