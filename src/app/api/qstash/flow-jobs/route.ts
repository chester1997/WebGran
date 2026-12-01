import { NextRequest, NextResponse } from "next/server";
import { verifyQstashSignature } from "@/lib/qstash";

// Chamado pelo Upstash QStash no horário marcado (ex.: 15 min depois do Pix) para processar a fila.
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const body = await req.text();
  if (!process.env.QSTASH_CURRENT_SIGNING_KEY) {
    return NextResponse.json({ error: "QStash não configurado." }, { status: 503 });
  }
  if (!verifyQstashSignature(req.headers.get("upstash-signature"), body)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  try {
    const { processFlowJobs } = await import("@/lib/flows/flow-jobs");
    const result = await processFlowJobs({ budgetMs: 50_000 });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[qstash/flow-jobs] Falhou:", (err as Error)?.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
