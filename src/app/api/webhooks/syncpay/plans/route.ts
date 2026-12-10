import { NextRequest, NextResponse } from "next/server";
import { checkPlanPayment } from "@/lib/plans/plan-service";

/** Aviso da SyncPay sobre um Pix de assinatura. O corpo é ignorado: o pagamento é sempre conferido na API da SyncPay. */
export async function POST(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("p") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Cobrança inválida." }, { status: 400 });
  try {
    return NextResponse.json({ status: await checkPlanPayment(id) });
  } catch (e) {
    console.error("[plans] webhook:", (e as Error)?.message);
    return NextResponse.json({ error: "Falha ao conferir." }, { status: 500 });
  }
}
