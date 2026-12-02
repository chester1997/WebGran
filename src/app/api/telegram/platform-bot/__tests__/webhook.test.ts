import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const handleManagedBotCreated = vi.fn();
const replyWithCreateButton = vi.fn();

vi.mock("@/lib/telegram/platform-bot", () => ({
  platformBotConfig: () => ({ token: "1:abc", username: "WebGranBot", webhookSecret: "s3cret", ready: true }),
  handleManagedBotCreated: (...a: unknown[]) => handleManagedBotCreated(...a),
  replyWithCreateButton: (...a: unknown[]) => replyWithCreateButton(...a),
}));

import { POST } from "../webhook/route";

function req(body: unknown, secret = "s3cret") {
  return new NextRequest("https://x/api/telegram/platform-bot/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
    body: JSON.stringify(body),
  });
}

describe("webhook do bot da plataforma", () => {
  beforeEach(() => {
    handleManagedBotCreated.mockReset();
    replyWithCreateButton.mockReset();
  });

  it("recusa sem o segredo certo", async () => {
    const res = await POST(req({ update_id: 1 }, "errado"));
    expect(res.status).toBe(401);
    expect(handleManagedBotCreated).not.toHaveBeenCalled();
  });

  it("guarda o bot criado pelo update managed_bot", async () => {
    const user = { id: 7, first_name: "Ana" };
    const bot = { id: 99, is_bot: true, first_name: "Vendas", username: "vendas_bot" };
    const res = await POST(req({ update_id: 2, managed_bot: { user, bot } }));
    expect(res.status).toBe(200);
    expect(handleManagedBotCreated).toHaveBeenCalledWith(user, bot);
  });

  it("aceita também a mensagem de serviço managed_bot_created", async () => {
    const from = { id: 7 };
    const bot = { id: 99, username: "vendas_bot" };
    await POST(req({ update_id: 3, message: { from, chat: { id: 7, type: "private" }, managed_bot_created: { bot } } }));
    expect(handleManagedBotCreated).toHaveBeenCalledWith(from, bot);
  });

  it("responde /start <código> com o botão do Mini App", async () => {
    await POST(req({ update_id: 4, message: { chat: { id: 7, type: "private" }, text: "/start abcDEF123_-xyz" } }));
    expect(replyWithCreateButton).toHaveBeenCalledWith(7, "abcDEF123_-xyz");
  });

  it("devolve 500 quando o token não vem (o Telegram reenvia)", async () => {
    handleManagedBotCreated.mockRejectedValueOnce(new Error("sem token"));
    const res = await POST(req({ update_id: 5, managed_bot: { user: { id: 7 }, bot: { id: 99 } } }));
    expect(res.status).toBe(500);
  });
});
