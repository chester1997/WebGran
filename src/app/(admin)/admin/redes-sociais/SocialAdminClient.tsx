"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import AdminPageHeader from "../../AdminPageHeader";
import { CARD, Field, INPUT, PRIMARY, SECONDARY, Tag, useAct } from "../precos/ui";
import { removeKeyAction, saveKeyAction, saveXLimitsAction, setTiktokPublicAction } from "./actions";

type Net = "x" | "instagram" | "tiktok";
interface Config {
  keys: Record<Net, { id: string; secretHint: string } | null>;
  tiktokPublic: boolean;
  xLimits: Record<string, number>;
}

const INFO: Record<Net, { name: string; where: string; idLabel: string; secretLabel: string; steps: string }> = {
  x: {
    name: "X (Twitter)",
    where: "developer.x.com",
    idLabel: "Client ID",
    secretLabel: "Client Secret",
    steps: "No app, ligue a autenticação OAuth 2.0 como \"Web App\", com permissão de leitura e escrita. Compre crédito para os posts.",
  },
  instagram: {
    name: "Instagram",
    where: "developers.facebook.com",
    idLabel: "ID do app do Instagram",
    secretLabel: "Chave secreta do app do Instagram",
    steps: "Crie um app do tipo Empresa e adicione \"API do Instagram com login do Instagram\". Os lojistas precisam de conta comercial ou de criador.",
  },
  tiktok: {
    name: "TikTok",
    where: "developers.tiktok.com",
    idLabel: "Client key",
    secretLabel: "Client secret",
    steps: "Adicione Login Kit e Content Posting API (com Direct Post) e verifique o domínio do site no app, senão o TikTok não baixa as imagens.",
  },
};

export default function SocialAdminClient({ config, plans, site }: { config: Config; plans: { id: string; name: string }[]; site: string }) {
  return (
    <div className="w-full flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
      <AdminPageHeader title="Redes sociais" subtitle="Apps do WebGran no X, Instagram e TikTok. Os lojistas só fazem login no perfil deles." />
      <section className="grid gap-4 xl:grid-cols-3">
        {(["x", "instagram", "tiktok"] as Net[]).map((n) => (
          <KeyCard key={`${n}-${config.keys[n]?.id ?? ""}-${config.keys[n]?.secretHint ?? ""}`} net={n} saved={config.keys[n]} callback={`${site}/api/social/callback/${n}`} tiktokPublic={config.tiktokPublic} />
        ))}
      </section>
      <XLimits key={JSON.stringify(config.xLimits)} plans={plans} saved={config.xLimits} />
    </div>
  );
}

function CopyLine({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => { void navigator.clipboard?.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }}
      className="flex w-full items-center gap-2 rounded-[6px] border border-white/[0.1] bg-[#0f0f10] px-3 py-2 text-left text-[13px] text-zinc-300 hover:border-white/20">
      <span className="min-w-0 flex-1 break-all">{value}</span>
      {done ? <Check className="h-4 w-4 shrink-0 text-[#60a5fa]" aria-label="Copiado" /> : <Copy className="h-4 w-4 shrink-0 text-zinc-500" aria-label="Copiar" />}
    </button>
  );
}

function KeyCard({ net, saved, callback, tiktokPublic }: { net: Net; saved: Config["keys"][Net]; callback: string; tiktokPublic: boolean }) {
  const info = INFO[net];
  const { busy, error, act } = useAct();
  const [id, setId] = useState(saved?.id ?? "");
  const [secret, setSecret] = useState("");
  const [removing, setRemoving] = useState(false);
  const changed = id.trim() !== (saved?.id ?? "") || !!secret.trim();
  const noFill = { autoComplete: "off", "data-1p-ignore": "true", "data-lpignore": "true", "data-bwignore": "true", spellCheck: false } as const;

  return (
    <form className={`${CARD} flex flex-col gap-4 p-5 sm:p-6`} onSubmit={(e) => { e.preventDefault(); act(() => saveKeyAction(net, id, secret), () => setSecret("")); }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-white">{info.name}</h2>
          <p className="text-[13px] text-zinc-500">{info.where}</p>
        </div>
        <Tag tone={saved ? "blue" : "gray"}>{saved ? "Configurado" : "Sem chave"}</Tag>
      </div>
      <p className="text-pretty text-[13.5px] leading-relaxed text-zinc-400">{info.steps}</p>
      <Field label="Endereço de retorno" hint="Cole este endereço no app, como redirect/callback URI.">
        <CopyLine value={callback} />
      </Field>
      <Field label={info.idLabel}>
        <input value={id} onChange={(e) => setId(e.target.value)} className={INPUT} {...noFill} />
      </Field>
      <Field label={info.secretLabel} hint={saved ? `Guardado: ${saved.secretHint}. Deixe vazio para manter.` : "Fica guardado criptografado. Ninguém vê depois de salvo."}>
        {/* Texto mascarado em vez de type=password: o navegador não oferece salvar nem preencher */}
        <input value={secret} onChange={(e) => setSecret(e.target.value)} className={`${INPUT} [-webkit-text-security:disc]`} placeholder={saved ? "••••••••" : ""} {...noFill} />
      </Field>
      {net === "tiktok" && saved && (
        <label className="flex items-start gap-3 text-[13.5px] text-zinc-300">
          <input type="checkbox" checked={tiktokPublic} disabled={busy} onChange={(e) => act(() => setTiktokPublicAction(e.target.checked))} className="mt-0.5 h-4 w-4 shrink-0 accent-[#3b82f6]" />
          <span>App aprovado na auditoria do TikTok <span className="block text-[12.5px] text-zinc-500">Desligado, os posts saem como privados, que é o que o TikTok permite antes da aprovação.</span></span>
        </label>
      )}
      {error && <p role="alert" className="text-[13.5px] text-red-300">{error}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2.5">
        <button type="submit" disabled={busy || !changed || !id.trim() || (!saved && !secret.trim())} className={PRIMARY}>Salvar chave</button>
        {saved && (removing ? (
          <>
            <button type="button" disabled={busy} onClick={() => act(() => removeKeyAction(net), () => setRemoving(false))} className={`${SECONDARY} !text-red-300`}>Confirmar remoção</button>
            <button type="button" onClick={() => setRemoving(false)} className={SECONDARY}>Manter</button>
          </>
        ) : (
          <button type="button" onClick={() => setRemoving(true)} className="text-[13.5px] text-red-300 hover:underline">Remover</button>
        ))}
      </div>
    </form>
  );
}

function XLimits({ plans, saved }: { plans: { id: string; name: string }[]; saved: Record<string, number> }) {
  const { busy, error, act } = useAct();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(plans.map((p) => [p.id, String(saved[p.id] ?? 0)])));
  const changed = plans.some((p) => values[p.id] !== String(saved[p.id] ?? 0));
  const valid = plans.every((p) => /^\d{1,6}$/.test(values[p.id] ?? ""));
  return (
    <form className={`${CARD} max-w-[640px] space-y-4 p-5 sm:p-6`} onSubmit={(e) => { e.preventDefault(); act(() => saveXLimitsAction(Object.fromEntries(plans.map((p) => [p.id, Number(values[p.id])])))); }}>
      <div>
        <h2 className="text-[16px] font-semibold text-white">Posts no X por mês</h2>
        <p className="mt-1 text-pretty text-[13.5px] leading-relaxed text-zinc-400">
          Cada post no X sai do seu crédito (cerca de US$ 0,015 sem link). Limite por loja, no mês. Com 0, o plano não posta no X. Instagram e TikTok não têm custo nem limite. Sua conta não tem limite.
        </p>
      </div>
      <ul className="divide-y divide-white/[0.06]">
        {plans.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-4 py-2.5">
            <label htmlFor={`xl-${p.id}`} className="min-w-0 text-[14.5px] text-zinc-200">{p.name}</label>
            <span className="flex items-center gap-2">
              <input id={`xl-${p.id}`} inputMode="numeric" value={values[p.id] ?? ""} onChange={(e) => setValues({ ...values, [p.id]: e.target.value.replace(/\D/g, "").slice(0, 6) })} className={`${INPUT} w-24 text-right tabular-nums`} />
              <span className="w-28 text-[12.5px] tabular-nums text-zinc-500">≈ US$ {((Number(values[p.id]) || 0) * 0.015).toFixed(2).replace(".", ",")} por loja</span>
            </span>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-[13.5px] text-red-300">{error}</p>}
      <button type="submit" disabled={busy || !changed || !valid} className={PRIMARY}>Salvar limites</button>
    </form>
  );
}
