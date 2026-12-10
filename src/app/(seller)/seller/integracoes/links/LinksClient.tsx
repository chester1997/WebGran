"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Link2, Pencil, Plus, Trash2 } from "lucide-react";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { ConfirmDialog } from "@/components/seller-v2";
import { LINK_BASE, UTM_KEYS, type BotOption, type LinkRow } from "@/lib/integrations/shared";
import { deleteLinkAction, saveLinkAction, setLinkActiveAction, setLinkBackupAction } from "../actions";
import { Alert, BTN, BTN2, CopyButton, Field, ICON_BTN, INPUT, Modal, Pick, SaveButton, SURFACE, Toggle, Unavailable, type Msg } from "../ui";

const TABS = [["links", "Links"], ["utm", "Parâmetros UTM"], ["backup", "Gestão de contingência"]] as const;
type Tab = (typeof TABS)[number][0];

/** O que colar no campo de parâmetros de cada plataforma de anúncio. */
const TEMPLATES = [
  {
    name: "Meta Ads (Facebook e Instagram)",
    where: "No anúncio: Rastreamento → Parâmetros de URL.",
    value: "utm_source=FB&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{placement}}",
  },
  {
    name: "TikTok Ads",
    where: "No anúncio: cole no fim do link de destino, depois de um ponto de interrogação (?).",
    value: "utm_source=tiktok&utm_campaign=__CAMPAIGN_NAME__|__CAMPAIGN_ID__&utm_medium=__AID_NAME__|__AID__&utm_content=__CID_NAME__|__CID__&utm_term=__PLACEMENT__",
  },
  {
    name: "Google Ads",
    where: "Na campanha: Configurações → Opções de URL → Sufixo do URL final.",
    value: "utm_source=google&utm_campaign={campaignid}&utm_medium={adgroupid}&utm_content={creative}&utm_term={keyword}",
  },
];
const UTM_LABEL: Record<(typeof UTM_KEYS)[number], string> = { utm_source: "Origem", utm_medium: "Mídia", utm_campaign: "Campanha", utm_content: "Conteúdo", utm_term: "Termo" };
const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type Draft = { id?: string; name: string; botId: string; utm: Record<string, string> };

export default function LinksClient({ bots, links }: { bots: BotOption[]; links: LinkRow[] | null }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [tab, setTab] = useState<Tab>("links");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<LinkRow | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [err, setErr] = useState<Msg>(null);
  const botLabel = (id: string) => bots.find((b) => b.id === id)?.label || "Bot removido";

  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okText?: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (okText ? { ok: true, text: okText } : null) : { ok: false, text: r.error });
      router.refresh();
    });
  const save = () =>
    start(async () => {
      const r = await saveLinkAction(draft!);
      if (!r.ok) return setErr({ ok: false, text: r.error });
      setDraft(null);
      setMsg({ ok: true, text: "Link salvo. Use-o como destino do anúncio." });
      router.refresh();
    });
  const newLink = () => {
    setErr(null);
    setDraft({ name: "", botId: bots[0]?.id || "", utm: {} });
  };

  return (
    <div className="w-full pb-10 space-y-4">
      <SellerPageHeader
        title="Links de Traqueamento"
        subtitle="Saiba qual anúncio trouxe cada lead e cada venda."
        actions={links && bots.length > 0 ? <button type="button" className={BTN} onClick={newLink}><Plus className="w-4 h-4" /> Novo link</button> : undefined}
      />
      {!links ? (
        <Unavailable />
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {TABS.map(([id, label]) => <Pick key={id} on={tab === id} onClick={() => setTab(id)}>{label}</Pick>)}
          </div>
          <Alert msg={msg} />

          {tab !== "utm" && links.length === 0 && (
            <div className={`${SURFACE} px-6 py-14 flex flex-col items-center text-center`}>
              <Link2 className="w-7 h-7 text-[#60a5fa]" />
              <p className="mt-3 text-[15px] font-semibold text-white">Nenhum link criado</p>
              <p className="mt-1 text-[13px] text-zinc-500 max-w-md">{bots.length ? "Crie um link, coloque no seu anúncio e veja aqui os cliques, leads e vendas que ele trouxe." : "Conecte um bot primeiro para criar um link."}</p>
              {bots.length > 0 && <button type="button" className={`${BTN} mt-4`} onClick={newLink}><Plus className="w-4 h-4" /> Novo link</button>}
            </div>
          )}

          {tab === "links" && links.length > 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {links.map((l) => (
                <div key={l.id} className={`${SURFACE} p-5 ${l.active ? "" : "opacity-60"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-semibold text-white truncate">{l.name}</h2>
                      <p className="text-[12.5px] text-zinc-500">Abre {botLabel(l.useBackup && l.backupBotId ? l.backupBotId : l.botId)}{l.useBackup ? " (reserva)" : ""}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Toggle on={l.active} disabled={busy} label={l.active ? "Desligar link" : "Ligar link"} onChange={(v) => act(() => setLinkActiveAction(l.id, v))} />
                      <button type="button" aria-label="Editar" className={ICON_BTN} onClick={() => { setErr(null); setDraft({ id: l.id, name: l.name, botId: l.botId, utm: l.utm }); }}><Pencil className="w-4 h-4" /></button>
                      <button type="button" aria-label="Excluir" className={ICON_BTN} onClick={() => setRemoving(l)}><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2 h-11 pl-3 pr-1.5 rounded-[8px] bg-[#0b0c0f] border border-white/[0.08]">
                    <span className="flex-1 truncate text-[13px] text-zinc-300">{LINK_BASE}{l.code}</span>
                    <CopyButton value={LINK_BASE + l.code} />
                  </div>
                  <dl className="mt-4 grid grid-cols-4 gap-3">
                    {([["Cliques", l.clicks], ["Leads", l.leads], ["Vendas", l.sales], ["Faturado", brl(l.revenueCents)]] as const).map(([k, v]) => (
                      <div key={k}><dt className="text-[11.5px] text-zinc-500">{k}</dt><dd className="text-[16px] font-bold text-white tabular-nums">{v}</dd></div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          )}

          {tab === "utm" && (
            <div className="space-y-4">
              <p className="text-[13px] text-zinc-400 max-w-[80ch]">As UTMs dizem de qual campanha, conjunto e anúncio a pessoa veio. Use seu link de traqueamento como destino do anúncio e cole os parâmetros da plataforma onde você anuncia.</p>
              {TEMPLATES.map((t) => (
                <div key={t.name} className={`${SURFACE} p-5`}>
                  <div className="flex items-start justify-between gap-3">
                    <div><h2 className="text-[14.5px] font-semibold text-white">{t.name}</h2><p className="text-[12.5px] text-zinc-500 mt-0.5">{t.where}</p></div>
                    <CopyButton value={t.value} />
                  </div>
                  <code className="block mt-3 rounded-[8px] bg-[#0b0c0f] border border-white/[0.08] p-3 text-[12px] text-zinc-300 break-all">{t.value}</code>
                </div>
              ))}
            </div>
          )}

          {tab === "backup" && links.length > 0 && (
            <div className="space-y-4">
              <p className="text-[13px] text-zinc-400 max-w-[80ch]">Escolha um bot reserva para cada link. Se o Telegram derrubar o bot principal, o link passa a abrir o reserva sozinho, sem você mexer no anúncio. Você também pode trocar na hora pelo botão.</p>
              <div className={`${SURFACE} divide-y divide-white/[0.05]`}>
                {links.map((l) => (
                  <div key={l.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-[14px] text-white truncate">{l.name}</div>
                      <div className="text-[12px] text-zinc-500">Principal: {botLabel(l.botId)}</div>
                    </div>
                    <select aria-label={`Bot reserva de ${l.name}`} disabled={busy} className={`${INPUT} sm:!w-[220px]`} value={l.backupBotId || ""} onChange={(e) => act(() => setLinkBackupAction(l.id, e.target.value || null, l.useBackup), "Bot reserva salvo.")}>
                      <option value="">Sem bot reserva</option>
                      {bots.filter((b) => b.id !== l.botId).map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                    </select>
                    <div className="flex items-center gap-2 text-[12.5px] text-zinc-400">
                      <Toggle on={l.useBackup} disabled={busy || !l.backupBotId} label="Usar o reserva agora" onChange={(v) => act(() => setLinkBackupAction(l.id, l.backupBotId, v), v ? "O link agora abre o bot reserva." : "O link voltou para o bot principal.")} />
                      Usar o reserva agora
                    </div>
                  </div>
                ))}
              </div>
              {bots.length < 2 && <p className="text-[12.5px] text-zinc-500">Você precisa de pelo menos dois bots na loja para ter um reserva.</p>}
            </div>
          )}
        </>
      )}

      {draft && (
        <Modal
          title={draft.id ? "Editar link" : "Novo link"}
          onClose={() => setDraft(null)}
          footer={<><button type="button" className={BTN2} onClick={() => setDraft(null)}>Cancelar</button><SaveButton busy={busy} onClick={save}>Salvar link</SaveButton></>}
        >
          <Alert msg={err} />
          <Field label="Nome"><input className={INPUT} placeholder="Ex.: Campanha de dezembro" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="Bot que o link abre">
            <select className={INPUT} value={draft.botId} onChange={(e) => setDraft({ ...draft, botId: e.target.value })}>
              {bots.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
          </Field>
          <div>
            <p className="text-[12.5px] font-medium text-zinc-300">UTMs padrão (opcional)</p>
            <p className="text-[11.5px] text-zinc-500 mt-0.5 mb-2">Valem quando o anúncio não manda as próprias UTMs. Útil para link na bio, grupos e parcerias.</p>
            <div className="grid grid-cols-2 gap-2">
              {UTM_KEYS.map((k) => (
                <input key={k} aria-label={UTM_LABEL[k]} placeholder={UTM_LABEL[k]} className={INPUT} maxLength={200} value={draft.utm[k] || ""} onChange={(e) => setDraft({ ...draft, utm: { ...draft.utm, [k]: e.target.value } })} />
              ))}
            </div>
          </div>
        </Modal>
      )}
      <ConfirmDialog
        isOpen={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => { const l = removing!; setRemoving(null); act(() => deleteLinkAction(l.id), "Link excluído."); }}
        title="Excluir link"
        description="O link para de funcionar nos anúncios e os números dele são apagados. Para só pausar, use o botão de ligar e desligar."
        confirmLabel="Excluir"
      />
    </div>
  );
}
