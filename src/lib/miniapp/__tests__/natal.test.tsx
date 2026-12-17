import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let saved: { value: string }[] = [];
const select = vi.fn();
vi.mock("@/db", () => ({ db: { select: () => { select(); return { from: () => ({ where: () => ({ limit: async () => saved }) }) }; } } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }), redirect: vi.fn() }));
vi.mock("@/app/(seller)/seller/bots/actions", () => ({ saveBotThemeAction: vi.fn(), setNatalAction: vi.fn() }));
vi.mock("@/app/(seller)/seller/assinatura/actions", () => ({}));

import PlansClient from "@/app/(seller)/seller/assinatura/PlansClient";
import BotThemesTab from "@/app/(seller)/seller/bots/components/BotThemesTab";
import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import { ALL_FEATURES, type PlanView } from "@/lib/plans/plans";
import { natalOnForStore } from "../natal";
import { themeMark } from "../theme-ids";

beforeEach(() => { saved = []; select.mockClear(); });

describe("Natal no tema Padrão", () => {
  it("só a loja da conta proprietária consegue desligar", async () => {
    saved = [{ value: "1" }];
    expect(await natalOnForStore({ id: "s1", ownerId: OWNER_USER_ID })).toBe(false);
    expect(await natalOnForStore({ id: "s2", ownerId: "outro" })).toBe(true);
    expect(select).toHaveBeenCalledTimes(1); // as outras lojas nem consultam o banco
    saved = [];
    expect(await natalOnForStore({ id: "s1", ownerId: OWNER_USER_ID })).toBe(true);
  });
  it("desligado, o Padrão volta ao visual normal e os outros temas não mudam", () => {
    expect(themeMark(null, true)).toBe("natal");
    expect(themeMark(null, false)).toBeNull();
    expect(themeMark("xds", false)).toBe("xds");
  });
  const tab = (natal: boolean | null) => renderToStaticMarkup(<BotThemesTab botId="b" botUsername="" currentTheme={null} ready natal={natal} />);
  it("o botão não aparece para as outras contas", () => {
    expect(tab(null)).not.toContain('role="switch"');
  });
  it("o botão mostra o estado salvo, e a prévia acompanha", () => {
    expect(tab(true)).toContain('aria-checked="true"');
    expect(tab(true)).toContain("/miniapp-themes/natal.webp");
    expect(tab(false)).toContain('aria-checked="false"');
    expect(tab(false)).toContain("/miniapp-themes/padrao.webp");
  });
});

describe("Assinatura com o plano vencido", () => {
  it("oferece renovar ou mudar para o Free, e nenhum aparece como plano atual", () => {
    const start = { id: "start", name: "Start", description: "", priceCents: 25000, days: 30, features: ALL_FEATURES, active: true };
    const view: PlanView = { ready: true, freeFeatures: ALL_FEATURES, plans: [start], referralCents: 0, creditCents: 0, coupon: null, plan: "free", planName: "Free", rate: 0, mustChoose: false, until: null, expired: "Start", payments: [] };
    const html = renderToStaticMarkup(<PlansClient view={view} feeCents={50} sales={10} isOwner={false} />);
    expect(html).toMatch(/<button(?![^>]*disabled="")[^>]*>Mudar para o Free/);
    expect(html).toContain("Renovar 30 dias");
    expect(html).toContain("Start (vencido)");
    expect(html).not.toContain("Plano atual");
  });
});
