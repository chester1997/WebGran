import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";

// Fila do Fluxo Básico (downsell, upsell, disparo) e vencimento dos planos dos fluxos.
// Feito para um agendador externo chamar a cada minuto com "Authorization: Bearer <CRON_SECRET>".
export const maxDuration = 60;

function isAuthorized(header: string): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  if (!isAuthorized(authHeader)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  const started = Date.now();
  try {
    const { processFlowJobs } = await import("@/lib/flows/flow-jobs");
    // Vendas: a cada 10 minutos confere no gateway os Pix pendentes e entrega o que ficou para trás
    const minute = new Date().getUTCMinutes();
    if (minute % 10 === 0) {
      try {
        const { reconcilePayments } = await import("@/lib/payments/pending-reconciliation");
        await reconcilePayments({ budgetMs: 12_000, sweepOld: minute === 30 });
      } catch (err) {
        console.warn("[cron/flow-jobs] Conferência de pagamentos:", (err as Error)?.message);
      }
    }
    // Integrações: entregas pendentes (webhooks e pixels). Falha aqui não para a fila dos fluxos.
    try {
      const { processDeliveries } = await import("@/lib/integrations/events");
      await processDeliveries({ limit: 50 });
    } catch (err) {
      console.warn("[cron/flow-jobs] Integrações:", (err as Error)?.message);
    }
    // Aviso de plano (Start/Pro) para vencer ou vencido
    try {
      const { sendPlanReminders } = await import("@/lib/plans/plan-reminders");
      await sendPlanReminders();
    } catch (err) {
      console.warn("[cron/flow-jobs] Avisos de plano:", (err as Error)?.message);
    }
    // Redes sociais: posts agendados que chegaram na hora
    try {
      const { processSocialPosts } = await import("@/lib/social/service");
      await processSocialPosts({ budgetMs: 15_000 });
    } catch (err) {
      console.warn("[cron/flow-jobs] Redes sociais:", (err as Error)?.message);
    }
    const result = await processFlowJobs({ budgetMs: Math.max(10_000, 45_000 - (Date.now() - started)) });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[cron/flow-jobs] Falhou:", (err as Error)?.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
