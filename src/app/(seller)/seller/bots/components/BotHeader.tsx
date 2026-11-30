"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Play,
  Pause,
  Edit3,
  Key,
  Trash2,
  Copy,
  Check,
  Link2,
  Bookmark,
  ChevronDown
} from "lucide-react";
import {
  SolarSellerConversasIcon,
  SolarSellerFilterIcon,
  SolarSquareShareLineBoldDuotone,
  SolarMenuDotsVerticalBoldDuotone,
} from "@/components/icons/solar/seller-icons";
import BotAvatar from "./BotAvatar";
import BotStatusBadge from "./BotStatusBadge";
import BotTabsNav from "./BotTabsNav";
import BotTabsNavV2 from "./BotTabsNavV2";
import SellerPageHeader from "@/components/layout/SellerPageHeader";

interface BotHeaderProps {
  bot: {
    id: string;
    botId: string;
    username: string;
    displayName: string;
    photoUrl: string | null;
    status: "active" | "paused" | "disconnected";
    storeName?: string;
    createdAt?: string;
    mode?: "PADRAO" | "MINI_APP" | string;
  };
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  onToggleStatus: () => void;
  onOpenRename: () => void;
  onOpenToken: () => void;
  onOpenDelete: () => void;
  isAdmin?: boolean;
  selectedPeriod?: "today" | "week" | "month" | "year";
  onSelectPeriod?: (period: "today" | "week" | "month" | "year") => void;
  onOpenConversasModal?: () => void;
  /** Redesign V2: true apenas para a conta proprietária (decidido no servidor). */
  useRedesignV2?: boolean;
  /** Aba Personalização (em teste: só bots da conta proprietária). */
  showPersonalization?: boolean;
  showThemes?: boolean;
}

export default function BotHeader({
  bot,
  activeTab,
  onSelectTab,
  onToggleStatus,
  onOpenRename,
  onOpenToken,
  onOpenDelete,
  isAdmin = false,
  selectedPeriod = "month",
  onSelectPeriod,
  onOpenConversasModal,
  useRedesignV2 = false,
  showPersonalization = false,
  showThemes = false,
}: BotHeaderProps) {
  const router = useRouter();
  const [copiedLink, setCopiedLink] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  const periodLabels: Record<"today" | "week" | "month" | "year", string> = {
    today: "Hoje",
    week: "Esta semana",
    month: "Este mês",
    year: "Este ano",
  };

  const currentPeriodLabel = periodLabels[selectedPeriod] || "Este mês";

  const handleCopyLink = () => {
    navigator.clipboard.writeText(`https://t.me/${bot.username}`);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const isRunning = bot.status === "active";

  const formattedDate = bot.createdAt
    ? new Date(bot.createdAt).toLocaleDateString("pt-BR", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })
    : null;

  return (
    <SellerPageHeader>
      <div className="flex flex-col w-full relative z-30 pt-0 sm:pt-4 pb-0.5 gap-2">
        {/* PRIMEIRA LINHA — Identificação e ações */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 w-full">
          {/* Bloco da Esquerda: Breadcrumb acima + Identificação do bot (Avatar, Nome, Status, Metadados) */}
          <div className="flex flex-col gap-2 min-w-0">
            {/* Breadcrumb ← Bots discreto e elegante com ótimo respiro superior e inferior */}
            <Link
              href="/seller/bots"
              prefetch={false}
              onClick={() => {
                router.refresh();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors w-fit group py-1"
              title="Voltar para a lista de bots"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300 transition-colors" />
              <span>Bots</span>
            </Link>

            {/* Identificação do Bot: Avatar + Nome + Metadados */}
            <div className="flex items-center gap-3 min-w-0">
              {/* Avatar circular do bot */}
              <BotAvatar
                photoUrl={bot.photoUrl}
                botId={bot.id}
                displayName={bot.displayName}
                username={bot.username}
                size="card"
                className="ring-2 ring-white/10 shadow-sm shrink-0"
              />

              <div className="min-w-0 space-y-0.5">
                {/* Linha 1: Nome do bot + Badge de Status */}
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-white truncate max-w-[180px] sm:max-w-xs md:max-w-md">
                    {bot.displayName}
                  </h1>

                  <BotStatusBadge status={bot.status} size="sm" />
                </div>

                {/* Linha 2: Metadados (Loja · @username · Conectado em · Link t.me com copiar) */}
                <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-zinc-400 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-zinc-300 font-medium shrink-0">
                    <Bookmark className="w-3 h-3 text-zinc-500" />
                    {bot.storeName || "WebGran"}
                  </span>

                  <span className="text-zinc-600 shrink-0">•</span>
                  <span className="font-mono text-zinc-400 shrink-0">@{bot.username}</span>

                  {formattedDate && (
                    <>
                      <span className="text-zinc-600 shrink-0 hidden md:inline">•</span>
                      <span className="text-zinc-500 shrink-0 hidden md:inline">Conectado em {formattedDate}</span>
                    </>
                  )}

                  <span className="text-zinc-600 shrink-0">•</span>

                  {/* Link t.me com botão de copiar */}
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-zinc-300 hover:border-white/20 transition-colors">
                    <Link2 className="w-3 h-3 text-[#3984FF] shrink-0" />
                    <span className="truncate max-w-[110px] sm:max-w-[150px]">t.me/{bot.username}</span>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="p-0.5 rounded text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                      title="Copiar link"
                    >
                      {copiedLink ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* À direita: Controles Desktop (>= lg: Linha Única Horizontal) */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0 self-center">
            {/* 1. Botão Conversas */}
            <button
              type="button"
              onClick={() => {
                if (onOpenConversasModal) onOpenConversasModal();
                else onSelectTab("conversas");
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-[10px] text-xs sm:text-sm font-medium border transition-all cursor-pointer h-9 group ${activeTab === "conversas"
                  ? "bg-[#3984FF]/15 text-[#3984FF] border-[#3984FF]/40 shadow-xs"
                  : "bg-[#18181B] hover:bg-[#202024] text-zinc-200 hover:text-white border-zinc-700/60 hover:border-zinc-500/80"
                }`}
            >
              <SolarSellerConversasIcon size={16} className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "conversas" ? "text-[#3984FF]" : "text-zinc-400 group-hover:text-zinc-200"}`} />
              <span>Conversas</span>
            </button>

            {/* 2. Botão Filtros (Período de Análise) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setFilterOpen(!filterOpen)}
                aria-expanded={filterOpen}
                aria-haspopup="true"
                className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-1.5 rounded-[10px] text-xs sm:text-sm font-medium border transition-all cursor-pointer h-9 group ${filterOpen
                    ? "bg-[#202024] text-white border-zinc-500 shadow-xs"
                    : "bg-[#18181B] hover:bg-[#202024] text-zinc-200 hover:text-white border-zinc-700/60 hover:border-zinc-500/80"
                  }`}
                title="Filtrar período da análise"
              >
                <SolarSellerFilterIcon size={14} className={`w-3.5 h-3.5 shrink-0 ${filterOpen ? "text-[#3984FF]" : "text-zinc-400 group-hover:text-zinc-200"} transition-colors`} />
                <span>Filtros</span>
                <span className="text-zinc-500 text-xs font-normal">•</span>
                <span className="text-[#3984FF] text-xs font-semibold">{currentPeriodLabel}</span>
                <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${filterOpen ? "rotate-180 text-white" : ""}`} strokeWidth={1.8} />
              </button>

              {filterOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setFilterOpen(false)}
                  />

                  <div className="absolute right-0 top-11 z-50 w-52 bg-[#18181D] border border-white/10 rounded-xl shadow-2xl py-1.5 text-xs animate-in fade-in-50 zoom-in-95 backdrop-blur-md">
                    <div className="px-3 py-1.5 text-[10px] font-semibold text-zinc-400 uppercase tracking-wider border-b border-white/[0.06] mb-1">
                      Período de Análise
                    </div>

                    {(
                      [
                        { id: "today", label: "Hoje" },
                        { id: "week", label: "Esta semana" },
                        { id: "month", label: "Este mês" },
                        { id: "year", label: "Este ano" },
                      ] as const
                    ).map((option) => {
                      const isSelected = selectedPeriod === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            onSelectPeriod?.(option.id);
                            setFilterOpen(false);
                          }}
                          className={`w-full px-3.5 py-2 text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#3984FF]/15 text-[#3984FF] font-semibold"
                              : "text-zinc-300 hover:text-white hover:bg-white/5"
                          }`}
                        >
                          <span>{option.label}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#3984FF] stroke-[2.5]" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* 3. Botão Abrir no Telegram */}
            <a
              href={`https://t.me/${bot.username}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-[10px] bg-[#18181B] hover:bg-[#202024] text-zinc-200 hover:text-white border border-zinc-700/60 hover:border-zinc-500/80 text-xs sm:text-sm font-medium transition-all h-9 group"
            >
              <SolarSquareShareLineBoldDuotone size={16} className="w-4 h-4 shrink-0 text-zinc-400 group-hover:text-zinc-200 transition-colors" />
              <span>Abrir no Telegram</span>
            </a>

            {/* 4. Menu de 3 Pontos */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                className="p-2 rounded-[10px] text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer h-9 w-9 flex items-center justify-center shrink-0 border border-zinc-700/60 hover:border-zinc-500/80 bg-[#18181B]"
                title="Opções do bot"
              >
                <SolarMenuDotsVerticalBoldDuotone size={16} className="w-4 h-4 shrink-0" />
              </button>

              {menuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setMenuOpen(false)}
                  />

                  <div className="absolute right-0 top-11 z-50 w-52 bg-[#18181D] border border-white/10 rounded-2xl shadow-2xl py-2 text-xs animate-in fade-in-50 zoom-in-95">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onToggleStatus();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-white/5 text-zinc-200 transition-colors"
                    >
                      {isRunning ? (
                        <>
                          <Pause className="w-4 h-4 text-amber-400" strokeWidth={1.8} />
                          <span>Pausar bot</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 text-emerald-400" strokeWidth={1.8} />
                          <span>Reativar bot</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenRename();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-white/5 text-zinc-200 transition-colors"
                    >
                      <Edit3 className="w-4 h-4 text-sky-400" strokeWidth={1.8} />
                      <span>Renomear apelido</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenToken();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-white/5 text-zinc-200 transition-colors"
                    >
                      <Key className="w-4 h-4 text-violet-400" strokeWidth={1.8} />
                      <span>Atualizar token</span>
                    </button>

                    <div className="h-px bg-white/5 my-1" />

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenDelete();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-rose-500/10 text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.8} />
                      <span>Excluir bot</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

        {/* CONTROLES MOBILE (< lg: DUAS LINHAS ORGANIZADAS) */}
        <div className="flex flex-col gap-2 w-full lg:hidden pt-1">
          {/* Linha 1: Conversas (amplo, maior destaque e área de toque) + Menu de 3 Pontos à direita */}
          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => {
                if (onOpenConversasModal) onOpenConversasModal();
                else onSelectTab("conversas");
              }}
              className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] text-xs sm:text-sm font-semibold border transition-all cursor-pointer h-10 ${
                activeTab === "conversas"
                  ? "bg-[#3984FF]/15 text-[#3984FF] border-[#3984FF]/40 shadow-xs"
                  : "bg-[#18181B] hover:bg-[#202024] text-zinc-200 hover:text-white border-zinc-700/60"
              }`}
            >
              <SolarSellerConversasIcon size={18} className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "conversas" ? "text-[#3984FF]" : "text-zinc-400"}`} />
              <span>Conversas</span>
            </button>

            {/* Menu de 3 Pontos à direita */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                className="w-10 h-10 rounded-[10px] bg-[#18181B] hover:bg-[#202024] border border-zinc-700/60 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Opções do bot"
                aria-label="Opções do bot"
                aria-expanded={menuOpen}
              >
                <SolarMenuDotsVerticalBoldDuotone size={18} className="w-4 h-4 shrink-0" />
              </button>

              {menuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setMenuOpen(false)}
                  />

                  <div className="absolute right-0 top-11 z-50 w-52 bg-[#18181D] border border-white/10 rounded-2xl shadow-2xl py-2 text-xs animate-in fade-in-50 zoom-in-95">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onToggleStatus();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-white/5 text-zinc-200 transition-colors"
                    >
                      {isRunning ? (
                        <>
                          <Pause className="w-4 h-4 text-amber-400" strokeWidth={1.8} />
                          <span>Pausar bot</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 text-emerald-400" strokeWidth={1.8} />
                          <span>Reativar bot</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenRename();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-white/5 text-zinc-200 transition-colors"
                    >
                      <Edit3 className="w-4 h-4 text-sky-400" strokeWidth={1.8} />
                      <span>Renomear apelido</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenToken();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-white/5 text-zinc-200 transition-colors"
                    >
                      <Key className="w-4 h-4 text-violet-400" strokeWidth={1.8} />
                      <span>Atualizar token</span>
                    </button>

                    <div className="h-px bg-white/5 my-1" />

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenDelete();
                      }}
                      className="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-rose-500/10 text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.8} />
                      <span>Excluir bot</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Linha 2: Abrir no Telegram + Filtros (lado a lado com largura equilibrada) */}
          <div className="grid grid-cols-2 gap-2 w-full">
            {/* Abrir no Telegram */}
            <a
              href={`https://t.me/${bot.username}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#18181B] hover:bg-[#202024] text-zinc-200 hover:text-white border border-zinc-700/60 text-xs font-medium transition-all h-10 truncate"
            >
              <SolarSquareShareLineBoldDuotone size={14} className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="truncate">Abrir no Telegram</span>
            </a>

            {/* Filtros */}
            <div className="relative w-full">
              <button
                type="button"
                onClick={() => setFilterOpen(!filterOpen)}
                aria-expanded={filterOpen}
                aria-haspopup="true"
                className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-[10px] text-xs font-medium border transition-all cursor-pointer h-10 truncate ${
                  filterOpen
                    ? "bg-[#202024] text-white border-zinc-500 shadow-xs"
                    : "bg-[#18181B] hover:bg-[#202024] text-zinc-200 hover:text-white border-zinc-700/60"
                }`}
                title="Filtrar período da análise"
              >
                <SolarSellerFilterIcon size={14} className={`w-3.5 h-3.5 ${filterOpen ? "text-[#3984FF]" : "text-zinc-400"} shrink-0`} />
                <span className="truncate">Filtros • <strong className="text-[#3984FF] font-semibold">{currentPeriodLabel}</strong></span>
                <ChevronDown className={`w-3 h-3 text-zinc-400 shrink-0 transition-transform ${filterOpen ? "rotate-180" : ""}`} strokeWidth={1.8} />
              </button>

              {filterOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setFilterOpen(false)}
                  />

                  <div className="absolute right-0 top-11 z-50 w-52 bg-[#18181D] border border-white/10 rounded-xl shadow-2xl py-1.5 text-xs animate-in fade-in-50 zoom-in-95 backdrop-blur-md">
                    <div className="px-3 py-1.5 text-[10px] font-semibold text-zinc-400 uppercase tracking-wider border-b border-white/[0.06] mb-1">
                      Período de Análise
                    </div>

                    {(
                      [
                        { id: "today", label: "Hoje" },
                        { id: "week", label: "Esta semana" },
                        { id: "month", label: "Este mês" },
                        { id: "year", label: "Este ano" },
                      ] as const
                    ).map((option) => {
                      const isSelected = selectedPeriod === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            onSelectPeriod?.(option.id);
                            setFilterOpen(false);
                          }}
                          className={`w-full px-3.5 py-2 text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#3984FF]/15 text-[#3984FF] font-semibold"
                              : "text-zinc-300 hover:text-white hover:bg-white/5"
                          }`}
                        >
                          <span>{option.label}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#3984FF] stroke-[2.5]" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        </div>

        {/* Linha divisória horizontal discreta entre as informações do bot e a navegação */}
        <div className="w-full h-px bg-white/[0.06] mt-1.5 sm:mt-2" />

        {/* SEGUNDA LINHA — Navegação horizontal integrada das 13 abas */}
        {useRedesignV2 ? (
          <BotTabsNavV2
            activeTab={activeTab}
            onSelectTab={onSelectTab}
            isAdmin={isAdmin}
            mode={bot.mode || "MINI_APP"}
            showPersonalization={showPersonalization}
            showThemes={showThemes}
          />
        ) : (
          <BotTabsNav
            activeTab={activeTab}
            onSelectTab={onSelectTab}
            isAdmin={isAdmin}
            mode={bot.mode || "MINI_APP"}
            showPersonalization={showPersonalization}
          />
        )}
      </div>
    </SellerPageHeader>
  );
}
