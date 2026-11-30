import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

let pathname = "/miniapp/loja";
let cart: any = {};
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));
vi.mock("@/components/miniapp/CartProvider", () => ({ useCart: () => cart }));

import { FloatingCartBar } from "../components/FloatingCartBar";

const render = () => renderToStaticMarkup(<FloatingCartBar storeSlug="loja" />);

describe("FloatingCartBar (barra flutuante do carrinho)", () => {
  beforeEach(() => {
    pathname = "/miniapp/loja";
    cart = { itemCount: 0, total: 0, subtotal: 0, progressiveDiscount: 0, progressivePromotion: null };
  });

  it("não aparece com o carrinho vazio", () => {
    expect(render()).toBe("");
  });

  it("mostra itens, total e Ver carrinho, sem faixa de combo quando não há desconto", () => {
    cart = { ...cart, itemCount: 1, total: 5, subtotal: 5 };
    const html = render();
    expect(html).toContain("1 item");
    expect(html).toContain("R$ 5,00");
    expect(html).toContain('href="/miniapp/loja/cart"');
    expect(html).toContain("Ver carrinho");
    expect(html).not.toContain("Combo!");
  });

  it("com combo aplicado mostra a faixa lilás com o preço do combo e o preço cheio riscado", () => {
    cart = {
      itemCount: 3,
      subtotal: 15.5,
      total: 10,
      progressiveDiscount: 5.5,
      progressivePromotion: { appliedTiers: [{ minQuantity: 3, priceCents: 1000, count: 1 }] },
    };
    const html = render();
    expect(html).toContain("Combo! 3 itens por R$ 10,00");
    expect(html).toContain("line-through");
    expect(html).toContain("R$ 15,50");
    expect(html).toContain("3 itens • R$ 10,00");
    expect(html).toContain("from-[#7c3aed]");
  });

  it("some na tela do carrinho e no status do pedido", () => {
    cart = { ...cart, itemCount: 2, total: 10, subtotal: 10 };
    pathname = "/miniapp/loja/cart";
    expect(render()).toBe("");
    pathname = "/miniapp/loja/order-status/abc";
    expect(render()).toBe("");
  });
});
