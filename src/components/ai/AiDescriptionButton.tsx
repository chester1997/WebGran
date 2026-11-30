"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { aiDescriptionAvailableAction, generateProductDescriptionAction } from "@/app/(seller)/seller/products/ai-actions";

// Uma consulta por carregamento da página: o botão aparece em vários formulários.
let availability: Promise<boolean> | null = null;
function checkAvailable() {
  if (!availability) availability = aiDescriptionAvailableAction().catch(() => false);
  return availability;
}

/**
 * "Gerar com IA" acima do campo Descrição do produto.
 * Lê a imagem de capa + nome (+ rascunho, se houver) e preenche a descrição.
 * Só aparece para quem tem a IA liberada (hoje: a conta proprietária).
 */
export function AiDescriptionButton({
  title,
  imageUrl,
  kind,
  current,
  onGenerated,
}: {
  title: string;
  imageUrl?: string | null;
  kind?: string;
  current?: string;
  onGenerated: (text: string) => void;
}) {
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    checkAvailable().then((ok) => alive && setAvailable(ok));
    return () => {
      alive = false;
    };
  }, []);

  if (!available) return null;

  const generate = async () => {
    setError(null);
    if (!title.trim()) {
      setError("Escreva o nome do produto primeiro.");
      return;
    }
    setLoading(true);
    const r = await generateProductDescriptionAction({ title, imageUrl: imageUrl || null, kind, current: current || null });
    setLoading(false);
    if (r.ok) onGenerated(r.text);
    else setError(r.error);
  };

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={generate}
        disabled={loading}
        title={imageUrl ? "Gera a descrição lendo a imagem e o nome do produto" : "Gera a descrição a partir do nome (envie a imagem para um texto melhor)"}
        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-[#3b82f6]/30 bg-[#3b82f6]/10 text-[11.5px] font-semibold text-[#93c5fd] hover:bg-[#3b82f6]/20 disabled:opacity-60 transition-colors"
      >
        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
        {loading ? "Gerando..." : "Gerar com IA"}
      </button>
      {error && <span className="text-[11px] text-[#f87171] text-right max-w-[260px]">{error}</span>}
    </span>
  );
}
