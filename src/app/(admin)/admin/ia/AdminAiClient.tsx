"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, Image as ImageIcon, KeyRound, Loader2, RefreshCw, Sparkles, Type, XCircle } from "lucide-react";
import AdminPageHeader from "../../AdminPageHeader";
import type { AiSettings, FreeModel } from "@/lib/ai/openrouter";
import { refreshFreeModelsAction, saveAiSettingsAction, testAiAction } from "./actions";

const CARD = "rounded-2xl border border-white/[0.08] bg-[#171717] p-5 space-y-4";
const INPUT = "w-full h-10 rounded-lg border border-white/10 bg-[#0f0f10] px-3 text-[13px] text-white outline-none focus:border-[#3b82f6]/60";

type Test = { ok: boolean; text: string; details?: string[]; hint?: string | null } | null;

export default function AdminAiClient({ settings, models: initialModels, modelsError }: { settings: AiSettings; models: FreeModel[]; modelsError: string | null }) {
  const router = useRouter();
  const [models, setModels] = useState(initialModels);
  const [listError, setListError] = useState(modelsError);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [textModel, setTextModel] = useState(settings.textModel);
  const [visionModel, setVisionModel] = useState(settings.visionModel);
  const [msg, setMsg] = useState<Test>(null);
  const [tests, setTests] = useState<Record<string, Test>>({});
  const [saving, startSave] = useTransition();
  const [refreshing, startRefresh] = useTransition();
  const [testing, setTesting] = useState<string | null>(null);

  const visionModels = useMemo(() => models.filter((m) => m.vision), [models]);

  const save = (removeKey = false) =>
    startSave(async () => {
      const r = await saveAiSettingsAction({ apiKey, removeKey, enabled, textModel, visionModel });
      setMsg(r.ok ? { ok: true, text: removeKey ? "Chave removida." : "Configuração salva." } : { ok: false, text: r.error });
      if (r.ok) {
        setApiKey("");
        router.refresh();
      }
    });

  const refresh = () =>
    startRefresh(async () => {
      const r = await refreshFreeModelsAction();
      if (r.ok && r.data) {
        setModels(r.data);
        setListError(null);
      } else if (!r.ok) setListError(r.error);
    });

  const test = async (kind: "text" | "vision") => {
    setTesting(kind);
    const r = await testAiAction(kind);
    setTesting(null);
    setTests((t) => ({
      ...t,
      [kind]:
        r.ok && r.data
          ? { ok: true, text: `${r.data.model} respondeu em ${(r.data.ms / 1000).toFixed(1)}s: “${r.data.reply}”` }
          : { ok: false, text: r.ok ? "Sem resposta." : r.error, details: r.details, hint: r.hint },
    }));
  };

  const ModelSelect = ({ value, onChange, list, label, icon }: { value: string; onChange: (v: string) => void; list: FreeModel[]; label: string; icon: React.ReactNode }) => (
    <label className="block space-y-1.5">
      <span className="flex items-center gap-2 text-[12.5px] font-semibold text-zinc-300">{icon}{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} bg-[#0f0f10]`}>
        <option value="auto">Automático (recomendado): escolhe e troca entre os gratuitos</option>
        {value !== "auto" && !list.some((m) => m.id === value) && <option value={value}>{value} (não está mais na lista grátis)</option>}
        {list.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} · {Math.round(m.context / 1000)}k
          </option>
        ))}
      </select>
    </label>
  );

  const Result = ({ t }: { t: Test }) =>
    t ? (
      <p className={`flex items-start gap-2 text-[12.5px] ${t.ok ? "text-emerald-300" : "text-red-300"}`}>
        {t.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
        <span className="break-words space-y-1.5 min-w-0">
          <span className="block">{t.text}</span>
          {t.hint && <span className="block text-amber-200">{t.hint}</span>}
          {t.details?.length ? (
            <span className="block rounded-md border border-white/[0.08] bg-black/30 p-2 font-mono text-[11px] text-zinc-400 space-y-0.5">
              {t.details.map((d, i) => (
                <span key={i} className="block break-all">{d}</span>
              ))}
            </span>
          ) : null}
        </span>
      </p>
    ) : null;

  return (
    <div className="flex-1 p-4 sm:p-6 lg:p-8 space-y-5 max-w-4xl w-full">
      <AdminPageHeader
        title="Agente de IA"
        badge={<span className="px-2 py-0.5 text-[10px] font-semibold bg-[#3b82f6]/10 text-[#60a5fa] border border-[#3b82f6]/20 rounded-md">Só você vê · em teste</span>}
        subtitle="Gera descrições de produto (lendo a imagem) e monta fluxos avançados a partir do que o vendedor pedir. Usa só modelos gratuitos do OpenRouter."
      />

      <section className={CARD}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-white"><KeyRound className="w-4 h-4 text-[#60a5fa]" />Chave do OpenRouter</h2>
            <p className="text-[12.5px] text-zinc-400 mt-1">
              Crie em openrouter.ai → Keys. Ela fica criptografada no banco e nunca aparece para os vendedores.
            </p>
          </div>
          <span className={`shrink-0 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${settings.hasKey ? "text-emerald-300 border-emerald-500/30 bg-emerald-500/10" : "text-zinc-400 border-white/10"}`}>
            {settings.hasKey ? `Cadastrada ${settings.keyHint}` : "Sem chave"}
          </span>
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={settings.hasKey ? "Cole uma nova chave para trocar" : "sk-or-v1-..."}
              autoComplete="off"
              className={`${INPUT} pr-10`}
            />
            <button type="button" onClick={() => setShowKey(!showKey)} aria-label={showKey ? "Esconder chave" : "Mostrar chave"} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-white">
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {settings.hasKey && (
            <button type="button" onClick={() => save(true)} disabled={saving} className="h-10 px-3 rounded-lg border border-white/10 text-[12.5px] text-zinc-300 hover:text-red-300 hover:border-red-500/30">
              Remover
            </button>
          )}
        </div>
        <label className="flex items-center justify-between gap-4 pt-1">
          <span>
            <span className="block text-[13px] font-semibold text-white">IA ligada</span>
            <span className="block text-[12px] text-zinc-500">Desligada, o botão “Gerar com IA” some de todas as telas.</span>
          </span>
          <button type="button" role="switch" aria-checked={enabled} onClick={() => setEnabled(!enabled)} className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${enabled ? "bg-[#3b82f6]" : "bg-zinc-700"}`}>
            <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-5" : ""}`} />
          </button>
        </label>
      </section>

      <section className={CARD}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-white"><Sparkles className="w-4 h-4 text-[#60a5fa]" />Modelos gratuitos</h2>
            <p className="text-[12.5px] text-zinc-400 mt-1">
              {models.length} modelos grátis agora ({visionModels.length} leem imagem). No automático, se um estiver ocupado ou sair do ar, a WebGran tenta o próximo sozinha.
            </p>
          </div>
          <button type="button" onClick={refresh} disabled={refreshing} className="shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-white/10 text-[12px] text-zinc-300 hover:text-white">
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />Atualizar lista
          </button>
        </div>
        {listError && <p className="text-[12.5px] text-amber-300">{listError}</p>}
        <div className="grid gap-4 md:grid-cols-2">
          <ModelSelect value={textModel} onChange={setTextModel} list={models} label="Textos e fluxos" icon={<Type className="w-4 h-4 text-[#60a5fa]" />} />
          <ModelSelect value={visionModel} onChange={setVisionModel} list={visionModels} label="Leitura da imagem do produto" icon={<ImageIcon className="w-4 h-4 text-[#60a5fa]" />} />
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Result t={msg} />
        <button type="button" onClick={() => save(false)} disabled={saving} className="ml-auto inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#3b82f6] text-white text-[13px] font-semibold hover:bg-[#2563eb] disabled:opacity-60">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}Salvar
        </button>
      </div>

      <section className={CARD}>
        <h2 className="text-[15px] font-semibold text-white">Testar</h2>
        <p className="text-[12.5px] text-zinc-400">Salve antes de testar. Aqui aparece qual modelo respondeu; para o vendedor isso nunca aparece.</p>
        <div className="flex flex-wrap gap-2">
          {(["text", "vision"] as const).map((k) => (
            <button key={k} type="button" onClick={() => test(k)} disabled={!!testing || !settings.hasKey} className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-[#3b82f6]/30 bg-[#3b82f6]/10 text-[12.5px] font-semibold text-[#93c5fd] disabled:opacity-50">
              {testing === k ? <Loader2 className="w-4 h-4 animate-spin" /> : k === "text" ? <Type className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
              {k === "text" ? "Testar texto" : "Testar leitura de imagem"}
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Result t={tests.text ?? null} />
          <Result t={tests.vision ?? null} />
        </div>
      </section>

      <section className="rounded-2xl border border-white/[0.06] p-5 text-[12.5px] text-zinc-400 space-y-1.5">
        <p className="font-semibold text-zinc-300">Onde a IA aparece (só na sua conta, por enquanto)</p>
        <p>• Produtos → Novo produto / Editar: botão <b className="text-zinc-200">Gerar com IA</b> acima da descrição, para grupo, link e vídeo.</p>
        <p>• Meus Fluxos → Criar fluxo → Avançado: <b className="text-zinc-200">Criar com IA</b>, descrevendo o fluxo em texto.</p>
      </section>
    </div>
  );
}
