"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { ChevronDown, ChevronUp, Lock, X } from "lucide-react";
import SidebarNavItem from "@/components/layout/SidebarNavItem";
import type { PlanNotice } from "@/lib/plans/plan-notice";
import { canUseWebStore, isOwnerUser, hasPlatformV2 } from "@/lib/bots/owner-guard";
import { plansVisible, type PlanFeature } from "@/lib/plans/plans";
import SalesVolumeCardV2 from "./SalesVolumeCardV2";
import {
  SolarSellerDashboardIcon,
  SolarSellerBotIcon,
  SolarSellerWelcomeIcon,
  SolarSellerBannersIcon,
  SolarSellerProductsIcon,
  SolarSellerCombosIcon,
  SolarSellerVideosIcon,
  SolarSellerCarouselsIcon,
  SolarSellerCategoriesIcon,
  SolarSellerClipsIcon,
  SolarSellerNotificationsIcon,
  SolarSellerCouponsIcon,
  SolarSellerOrdersIcon,
  SolarSellerFinanceIcon,
  SolarSellerCustomersIcon,
  SolarSellerGatewaysIcon,
  SolarSellerSettingsIcon,
  SolarSellerBackToAdminIcon,
  SolarSellerLogoutIcon,
  SolarSellerSalesVolumeIcon,
  SolarSellerFlowsIcon,
  SolarSellerWebStoreIcon,
  SolarSellerRecoveryIcon,
  SolarSellerRepostIcon,
  SolarSellerTrackingIcon,
  SolarSellerTrackingLinksIcon,
  SolarSellerWebhooksIcon,
  SolarSellerSubscriptionIcon,
} from "@/components/icons/solar/seller-icons";

export interface SellerProfileData {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role?: string;
  /** Plano em vigor (free ou o id de um plano pago) */
  plan?: string;
  /** Recursos fora do plano da conta */
  lockedFeatures?: PlanFeature[];
  /** Conta nova que ainda não escolheu o plano */
  mustChoosePlan?: boolean;
  /** Plano pago para vencer em até 3 dias, ou que acabou de vencer */
  planNotice?: PlanNotice | null;
  /** Nome do Start/Pro que venceu: painel bloqueado até pagar ou mudar para o Free */
  planExpired?: string | null;
  /** O Repost já faz parte de algum plano: aparece no menu */
  repostReleased?: boolean;
}

interface SellerSidebarProps {
  sellerProfile: SellerProfileData | null;
  totalRevenue: number;
  salesGoal?: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onNavigateMobile?: (href: string) => void;
  isMobileDrawer?: boolean;
}

export default function SellerSidebar({
  sellerProfile,
  totalRevenue,
  salesGoal = 15000.0,
  onCloseMobile,
  onNavigateMobile,
  isMobileDrawer = false,
}: SellerSidebarProps) {
  const pathname = usePathname();

  // Subitens do Bot Telegram
  const botTelegramSubItems = [
    { name: "Configuração", href: "/seller/store", icon: SolarSellerBotIcon },
    { name: "Boas-vindas", href: "/seller/boas-vindas", icon: SolarSellerWelcomeIcon },
    { name: "Banners", href: "/seller/banners", icon: SolarSellerBannersIcon },
    { name: "Produtos", href: "/seller/products", icon: SolarSellerProductsIcon },
    { name: "Combos", href: "/seller/combos", icon: SolarSellerCombosIcon },
    { name: "Biblioteca de Vídeos", href: "/seller/videos", icon: SolarSellerVideosIcon },
    { name: "Carrosséis", href: "/seller/carousels", icon: SolarSellerCarouselsIcon },
    { name: "Categorias", href: "/seller/categories", icon: SolarSellerCategoriesIcon },
    { name: "Clips", href: "/seller/bot/clips", icon: SolarSellerClipsIcon },
    { name: "Notificações", href: "/seller/bot/notifications", icon: SolarSellerNotificationsIcon },
    { name: "Cupons", href: "/seller/coupons", icon: SolarSellerCouponsIcon },
  ];

  // Subitens de Vendas
  const salesItems = [
    { name: "Pedidos", href: "/seller/orders", icon: SolarSellerOrdersIcon },
    { name: "Financeiro", href: "/seller/financeiro", icon: SolarSellerFinanceIcon },
    { name: "Clientes", href: "/seller/customers", icon: SolarSellerCustomersIcon },
  ];

  // Integrações
  const integrationItems = [
    { name: "Traqueamento", href: "/seller/integracoes/traqueamento", icon: SolarSellerTrackingIcon, feature: "tracking" as const },
    { name: "Links de Traqueamento", href: "/seller/integracoes/links", icon: SolarSellerTrackingLinksIcon, feature: "links" as const },
    { name: "Webhooks", href: "/seller/integracoes/webhooks", icon: SolarSellerWebhooksIcon, feature: "webhooks" as const },
  ];

  // Subitens de Conta
  const accountItems = [
    { name: "Gateways", href: "/seller/recebimentos", icon: SolarSellerGatewaysIcon },
    { name: "Indique e ganhe", href: "/seller/indicacoes", icon: SolarSellerCouponsIcon, feature: "affiliates" as const },
    ...(plansVisible(sellerProfile) ? [{ name: "Assinatura", href: "/seller/assinatura", icon: SolarSellerSubscriptionIcon }] : []),
    { name: "Configurações", href: "/seller/settings", icon: SolarSellerSettingsIcon },
  ];

  const isAdminOrSuperAdmin = sellerProfile?.role === "admin" || sellerProfile?.role === "super_admin";

  // Redesign V2 e Meus Fluxos liberados para todos; Repost aparece para o dono e quando entra em algum plano
  const isOwner = hasPlatformV2(sellerProfile);
  const canUseFlows = isOwner;
  const canUseRepost = isOwnerUser(sellerProfile) || !!sellerProfile?.repostReleased;
  const webStore = canUseWebStore(sellerProfile);
  // O que não faz parte do plano da conta fica com cadeado
  const lockIcon = (feature: PlanFeature) => (sellerProfile?.lockedFeatures?.includes(feature) ? <Lock className="w-3.5 h-3.5 shrink-0 text-zinc-500" aria-label="Fora do seu plano" /> : null);
  const isBotsRouteActive = pathname === "/seller/bots" || pathname.startsWith("/seller/bots/");

  const visibleBotSubItems = botTelegramSubItems.filter((item) => {
    if (item.href === "/seller/categories") {
      return isAdminOrSuperAdmin;
    }
    return true;
  });

  const isBotChildActive = visibleBotSubItems.some(
    (item) => pathname === item.href || pathname.startsWith(item.href + "/")
  );

  const [userManuallyToggledBot, setUserManuallyToggledBot] = useState<boolean | null>(null);

  // Reset toggle override ao navegar
  useEffect(() => {
    setUserManuallyToggledBot(null);
  }, [pathname]);

  const botGroupOpen = userManuallyToggledBot !== null ? userManuallyToggledBot : isBotChildActive;

  // Métricas do volume de vendas
  const percentage = Math.min(100, Math.max(0, (totalRevenue / salesGoal) * 100));
  const formattedRevenue = totalRevenue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const formattedGoal = salesGoal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const initialLetter = (sellerProfile?.name || sellerProfile?.email || "V").charAt(0).toUpperCase();

  const handleLinkClick = (e?: React.MouseEvent, href?: string) => {
    if (isMobileDrawer) {
      if (onNavigateMobile && href) {
        if (e && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          onNavigateMobile(href);
          return;
        }
      }
      if (onCloseMobile) {
        onCloseMobile();
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between h-full min-h-0 bg-[var(--seller-bg,#0A0A0A)]">
      {/* ==================================================== */}
      {/* BRAND HEADER: Altura padronizada de 112px (--header-h)*/}
      {/* ==================================================== */}
      <div className="h-[var(--header-h,112px)] min-h-[var(--header-h,112px)] max-h-[var(--header-h,112px)] px-5 lg:px-[var(--sidebar-pad-x,28px)] flex items-center justify-between shrink-0 select-none">
        <Link href="/seller" onClick={(e) => handleLinkClick(e, "/seller")} className="flex items-center gap-3 min-w-0">
          <Image
            src="/logo-webgran-icon.png"
            alt="WebGran"
            width={40}
            height={40}
            priority
            className={`w-10 h-10 ${isOwner ? "rounded-md" : "rounded-xl"} object-contain shrink-0 select-none`}
          />
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-[18px] text-white tracking-tight leading-tight">
              WebGran
            </span>
            <span className="text-[12px] font-medium text-[#3984FF] tracking-normal leading-tight">
              Painel do Vendedor
            </span>
          </div>
        </Link>

        {isMobileDrawer && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer ml-auto"
            aria-label="Fechar menu"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ==================================================== */}
      {/* NAVEGAÇÃO PRINCIPAL (px padronizado de 28px no desktop) */}
      {/* ==================================================== */}
      <nav
        tabIndex={0}
        aria-label="Navegação do Vendedor"
        className="flex-1 overflow-y-auto px-5 lg:px-[var(--sidebar-pad-x,28px)] py-4 space-y-[var(--nav-item-gap,4px)] sidebar-scroll focus-visible:outline-none"
      >
        {/* ==================================================== */}
        {/* SEÇÃO 1: GERAL                                       */}
        {/* ==================================================== */}
        <div className="pt-1">
          <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
            <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
              GERAL
            </span>
            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>
          <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
            <SidebarNavItem
              href="/seller"
              label="Dashboard"
              isActive={pathname === "/seller" || pathname === "/seller/dashboard"}
              onClick={(e) => handleLinkClick(e, "/seller")}
              icon={SolarSellerDashboardIcon}
              accent="blue"
            />
          </div>
        </div>

        {/* ==================================================== */}
        {/* SEÇÃO 2: BOT TELEGRAM / BOTS (EXCLUSIVO PROPRIETÁRIO) */}
        {/* ==================================================== */}
        <div className="mt-[var(--section-label-margin-top,28px)]">
          <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
            <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
              {isOwner ? "BOTS" : "BOT TELEGRAM"}
            </span>
            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>

          <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
            {/* Opção BOTS direta exclusiva da conta proprietária com o mesmo padrão visual compartilhado */}
            {isOwner && (
              <SidebarNavItem
                href="/seller/bots"
                label="Bots"
                isActive={isBotsRouteActive}
                onClick={(e) => handleLinkClick(e, "/seller/bots")}
                icon={SolarSellerBotIcon}
                accent="blue"
              >{lockIcon("bots")}</SidebarNavItem>
            )}

            {/* Acordeão do Bot Telegram (Apenas para vendedores comuns — no proprietário os recursos foram integrados na página do bot) */}
            {!isOwner && (
              <>
                <SidebarNavItem
                  label="Configurações do Bot"
                  isActive={isBotChildActive}
                  icon={SolarSellerBotIcon}
                  accent="blue"
                  onClick={() => setUserManuallyToggledBot(!botGroupOpen)}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 h-[var(--nav-item-h,44px)] min-h-[var(--nav-item-h,44px)] rounded-[var(--nav-radius,12px)] text-[var(--nav-font,15px)] text-left transition-all duration-150 cursor-pointer ${
                    isBotChildActive
                      ? "bg-[#1c1c1c] text-white font-semibold border border-white/[0.04]"
                      : "text-zinc-400 hover:bg-white/[0.04] hover:text-white font-medium"
                  }`}
                >
                  {botGroupOpen ? (
                    <ChevronUp className="w-4 h-4 shrink-0 text-zinc-400 transition-transform duration-150 ml-1.5" strokeWidth={1.8} />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0 text-zinc-500 transition-transform duration-150 ml-1.5" strokeWidth={1.8} />
                  )}
                </SidebarNavItem>

                {/* Subitens com árvore de conexão SVG */}
                {botGroupOpen && (
                  <div className="relative pl-5 space-y-[var(--nav-item-gap,4px)] my-1">
                    {visibleBotSubItems.map((item, index) => {
                      const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
                      const isLast = index === visibleBotSubItems.length - 1;

                      return (
                        <div key={item.href} className="relative flex items-center">
                          <svg className="absolute -left-3 top-0 bottom-0 w-3.5 h-full pointer-events-none" overflow="visible">
                            <line x1="0" y1="0" x2="0" y2={isLast ? "16" : "100%"} stroke="rgba(255,255,255,0.12)" strokeWidth="1.25" />
                            <path d="M 0 0 V 8 Q 0 16 6 16 H 10" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1.25" strokeLinecap="round" />
                          </svg>

                          <SidebarNavItem
                            href={item.href}
                            label={item.name}
                            isActive={isActive}
                            onClick={(e) => handleLinkClick(e, item.href)}
                            icon={item.icon}
                            iconSize={17}
                            accent="blue"
                            iconClassName={`w-[17px] h-[17px] shrink-0 transition-colors ${isActive ? "text-[#3984FF]" : "text-zinc-400"}`}
                            className={`w-full flex items-center gap-3 px-3 py-2 min-h-[40px] rounded-[10px] text-[14px] transition-all duration-150 relative overflow-hidden ${
                              isActive
                                ? "bg-[#1c1c1c] text-white font-semibold border border-white/[0.04]"
                                : "bg-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-white font-medium"
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* ==================================================== */}
        {/* CONTEÚDO (EXCLUSIVO PROPRIETÁRIO): ferramentas da loja */}
        {/* toda, usadas pelos bots e pela Loja Web               */}
        {/* ==================================================== */}
        {isOwner && (
          <div className="mt-[var(--section-label-margin-top,28px)]">
            <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
              <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
                CONTEÚDO
              </span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>
            <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
              <SidebarNavItem
                href="/seller/videos"
                label="Biblioteca de Vídeos"
                isActive={pathname === "/seller/videos" || pathname.startsWith("/seller/videos/")}
                onClick={(e) => handleLinkClick(e, "/seller/videos")}
                icon={SolarSellerVideosIcon}
                accent="blue"
              >{lockIcon("videos")}</SidebarNavItem>
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* AUTOMAÇÕES                                            */}
        {/* ==================================================== */}
        {(canUseFlows || webStore) && (
          <div className="mt-[var(--section-label-margin-top,28px)]">
            <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
              <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
                {canUseFlows ? "AUTOMAÇÕES" : "LOJA WEB"}
              </span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>
            <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
              {canUseFlows && (
                <SidebarNavItem
                  href="/seller/fluxos"
                  label="Meus Fluxos"
                  isActive={pathname === "/seller/fluxos" || pathname.startsWith("/seller/fluxos/")}
                  onClick={(e) => handleLinkClick(e, "/seller/fluxos")}
                  icon={SolarSellerFlowsIcon}
                  accent="blue"
                >{lockIcon("flows")}</SidebarNavItem>
              )}
              {canUseRepost && (
                <SidebarNavItem
                  href="/seller/automacoes/repost"
                  label="Repost"
                  isActive={pathname === "/seller/automacoes/repost" || pathname.startsWith("/seller/automacoes/repost/")}
                  onClick={(e) => handleLinkClick(e, "/seller/automacoes/repost")}
                  icon={SolarSellerRepostIcon}
                  accent="blue"
                >{lockIcon("repost")}</SidebarNavItem>
              )}
              {/* Redes sociais: em teste, só a conta proprietária */}
              {isOwnerUser(sellerProfile) && (
                <SidebarNavItem
                  href="/seller/automacoes/redes-sociais"
                  label="Redes sociais"
                  isActive={pathname.startsWith("/seller/automacoes/redes-sociais")}
                  onClick={(e) => handleLinkClick(e, "/seller/automacoes/redes-sociais")}
                  icon={SolarSellerBannersIcon}
                  accent="blue"
                />
              )}
              {webStore && (
                <SidebarNavItem
                  href="/seller/loja-web"
                  label="Loja Web"
                  isActive={pathname === "/seller/loja-web" || pathname.startsWith("/seller/loja-web/")}
                  onClick={(e) => handleLinkClick(e, "/seller/loja-web")}
                  icon={SolarSellerWebStoreIcon}
                  accent="blue"
                >{lockIcon("webstore")}</SidebarNavItem>
              )}
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* MARKETING (EXCLUSIVO PROPRIETÁRIO — fase de testes)  */}
        {/* ==================================================== */}
        {isOwner && (
          <div className="mt-[var(--section-label-margin-top,28px)]">
            <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
              <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
                MARKETING
              </span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>
            <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
              <SidebarNavItem
                href="/seller/marketing/recuperacao"
                label="Recuperação de vendas"
                isActive={pathname === "/seller/marketing/recuperacao" || pathname.startsWith("/seller/marketing/recuperacao/")}
                onClick={(e) => handleLinkClick(e, "/seller/marketing/recuperacao")}
                icon={SolarSellerRecoveryIcon}
                accent="blue"
              >{lockIcon("recovery")}</SidebarNavItem>
            </div>
          </div>
        )}

        {/* INTEGRAÇÕES (EXCLUSIVO PROPRIETÁRIO — fase de testes) */}
        {canUseFlows && (
          <div className="mt-[var(--section-label-margin-top,28px)]">
            <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
              <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
                INTEGRAÇÕES
              </span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>
            <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
              {integrationItems.map((item) => (
                <SidebarNavItem
                  key={item.href}
                  href={item.href}
                  label={item.name}
                  isActive={pathname === item.href}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  icon={item.icon}
                  accent="blue"
                >{lockIcon(item.feature)}</SidebarNavItem>
              ))}
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* SEÇÃO 3: VENDAS                                      */}
        {/* ==================================================== */}
        <div className="mt-[var(--section-label-margin-top,28px)]">
          <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
            <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
              VENDAS
            </span>
            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>
          <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
            {salesItems.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href + "/");

              return (
                <SidebarNavItem
                  key={item.href}
                  href={item.href}
                  label={item.name}
                  isActive={isActive}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  icon={item.icon}
                  accent="blue"
                />
              );
            })}
          </div>
        </div>

        {/* ==================================================== */}
        {/* SEÇÃO 4: CONTA                                       */}
        {/* ==================================================== */}
        <div className="mt-[var(--section-label-margin-top,28px)]">
          <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
            <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
              CONTA
            </span>
            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>
          <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
            {accountItems.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href + "/");

              return (
                <SidebarNavItem
                  key={item.href}
                  href={item.href}
                  label={item.name}
                  isActive={isActive}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  icon={item.icon}
                  accent="blue"
                >{"feature" in item && item.feature ? lockIcon(item.feature) : null}</SidebarNavItem>
              );
            })}
          </div>
        </div>
      </nav>

      {/* ==================================================== */}
      {/* RODAPÉ: CARD DE VOLUME, VOLTAR AO ADMIN & USUÁRIO    */}
      {/* ==================================================== */}
      <div className="px-5 lg:px-[var(--sidebar-pad-x,28px)] py-4 border-t border-white/[0.06] space-y-3 bg-[var(--seller-bg,#0A0A0A)] shrink-0">
        
        {/* Card de Volume de Vendas (V2 + meta de R$ 50 mil só para a conta proprietária) */}
        {isOwner ? (
          <SalesVolumeCardV2 totalRevenue={totalRevenue} />
        ) : (
        <div className="p-3.5 rounded-[12px] bg-[#0F1014] border border-white/[0.06] space-y-2 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-zinc-300">
              <SolarSellerSalesVolumeIcon size={20} className="text-[#3984FF] shrink-0" />
              <span className="text-[13px] font-medium text-zinc-200">
                Volume de vendas
              </span>
            </div>
            <span className="text-[12px] font-bold font-mono px-2 py-0.5 rounded-md bg-[#3984FF]/10 text-[#3984FF] border border-[#3984FF]/20 tabular-nums">
              {percentage.toFixed(0)}%
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between font-mono tabular-nums">
              <span className="font-bold text-white text-[13px] tracking-tight">
                {formattedRevenue}
              </span>
              <span className="text-[12px] text-zinc-400">
                / {formattedGoal}
              </span>
            </div>

            {/* Barra de Progresso Fina Azul */}
            <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#3984FF] rounded-full transition-all duration-500 ease-out"
                style={{ width: `${percentage}%` }}
              />
            </div>
          </div>
        </div>
        )}

        {/* Botão "Voltar ao Admin" */}
        {isAdminOrSuperAdmin && (
          <Link
            href="/admin"
            onClick={(e) => handleLinkClick(e, "/admin")}
            className="flex items-center gap-3 px-3 h-[var(--nav-item-h,44px)] min-h-[var(--nav-item-h,44px)] rounded-[var(--nav-radius,12px)] text-[var(--nav-font,15px)] font-medium text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-colors"
          >
            <SolarSellerBackToAdminIcon size={20} className="text-zinc-400 shrink-0" />
            <span className="truncate flex-1">Voltar ao Admin</span>
          </Link>
        )}

        {/* Perfil do Vendedor & Logout */}
        <div className="flex items-center justify-between p-3 rounded-[12px] bg-[#0F1014] border border-white/[0.06]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-[38px] h-[38px] rounded-xl bg-[#1D4ED8] flex items-center justify-center border border-[#3984FF]/30 shrink-0 font-bold text-[14px] text-white overflow-hidden">
              {sellerProfile?.avatarUrl ? (
                <img src={sellerProfile.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                initialLetter
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-bold text-white truncate leading-tight">
                {sellerProfile?.name || "Vendedor"}
              </p>
              <p className="text-[12px] text-zinc-400 truncate mt-0.5 leading-tight">
                {sellerProfile?.email || "vendedor@webgran.online"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (isMobileDrawer && onCloseMobile) onCloseMobile();
              signOut({ callbackUrl: "/login" });
            }}
            className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0 ml-1"
            title="Sair da conta"
          >
            <SolarSellerLogoutIcon size={20} className="text-zinc-400 hover:text-rose-400 transition-colors" />
          </button>
        </div>
      </div>
    </div>
  );
}
