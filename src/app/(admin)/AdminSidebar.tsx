"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Menu,
  X,
  LogOut,
  ChevronDown,
  ChevronUp,
  Camera,
  Trash2,
  Lock,
  Check,
  AlertCircle,
  Loader2,
  UserCog,
} from "lucide-react";
import { signOut } from "next-auth/react";
import SidebarNavItem from "@/components/layout/SidebarNavItem";
import {
  SolarSpeedometerMiddleIcon,
  SolarBotIcon,
  SolarCartLarge2Icon,
  SolarUserIdIcon,
  SolarUsersGroupRoundedIcon,
  SolarHandMoneyIcon,
  SolarChart2Icon,
  SolarBoxIcon,
  SolarCard2Icon,
  SolarTuning4Icon,
  SolarWalletMoneyIcon,
  SolarVideoLibraryIcon,
  SolarClapperboardPlayIcon,
  SolarCloudStorageIcon,
  SolarPaletteRoundIcon,
  SolarSettingsIcon,
  SolarShop2Icon,
  SolarCupStarIcon,
  SolarRankingIcon,
} from "@/components/icons/solar";
import { SolarMagicStickBoldDuotone, SolarSellerSubscriptionIcon } from "@/components/icons/solar/seller-icons";
import { isOwnerUser } from "@/lib/bots/owner-guard";

interface AdminUser {
  id?: string;
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  role?: string | null;
}

interface AdminSidebarProps {
  user: AdminUser;
}

export default function AdminSidebar({ user }: AdminSidebarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<AdminUser>(user);

  const hamburgerButtonRef = useRef<HTMLButtonElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const prevMobileOpenRef = useRef(mobileOpen);

  useEffect(() => {
    setCurrentUser(user);
  }, [user]);

  // Drawer accessibility: manage focus and Escape key
  useEffect(() => {
    if (mobileOpen) {
      const focusTarget = closeButtonRef.current || sidebarRef.current;
      focusTarget?.focus();

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setMobileOpen(false);
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    } else if (prevMobileOpenRef.current && !mobileOpen) {
      hamburgerButtonRef.current?.focus();
    }
    prevMobileOpenRef.current = mobileOpen;
  }, [mobileOpen]);

  // Section 1: BOT
  const botItems = [
    { label: "Bots", href: "/admin/bots", icon: SolarBotIcon },
  ];

  // Section 2: VENDAS
  const salesItems = [
    { label: "Pedidos", href: "/admin/orders", icon: SolarCartLarge2Icon },
    { label: "Clientes", href: "/admin/customers", icon: SolarUserIdIcon },
    { label: "Vendedores e Taxas", href: "/admin/sellers", icon: SolarUsersGroupRoundedIcon },
    { label: "Comissão da Plataforma", href: "/admin/commission", icon: SolarHandMoneyIcon },
    ...(isOwnerUser(user) ? [{ label: "Afiliados", href: "/admin/afiliados", icon: SolarWalletMoneyIcon }] : []),
    { label: "Relatórios", href: "/admin/reports", icon: SolarChart2Icon },
    ...(isOwnerUser(user) ? [{ label: "Mais vendidos", href: "/admin/top-products", icon: SolarRankingIcon }] : []),
    { label: "Premiações", href: "/admin/premiacoes", icon: SolarCupStarIcon },
  ];

  // Section 3: PLATAFORMA
  const platformItems = [
    ...(isOwnerUser(user) ? [{ label: "Preços Start e Pro", href: "/admin/precos", icon: SolarSellerSubscriptionIcon }] : []),
    { label: "Planos WebGran", href: "/admin/plans", icon: SolarBoxIcon },
    { label: "Assinaturas WebGran", href: "/admin/subscriptions", icon: SolarCard2Icon },
    { label: "Recursos & Features", href: "/admin/features", icon: SolarTuning4Icon },
    { label: "Gateways dos Vendedores", href: "/admin/seller-gateways", icon: SolarWalletMoneyIcon },
    // Agente de IA: só a conta proprietária configura (chave do OpenRouter)
    ...(isOwnerUser(user) ? [{ label: "Agente de IA", href: "/admin/ia", icon: SolarMagicStickBoldDuotone }] : []),
  ];

  // Submenu: Biblioteca de Vídeos
  const videoLibraryItems = [
    { label: "Visão Geral", href: "/admin/video-library", icon: SolarClapperboardPlayIcon },
    { label: "Planos de Armazenamento", href: "/admin/video-library/plans", icon: SolarCloudStorageIcon },
  ];

  const isVideoActive = videoLibraryItems.some(
    (i) => pathname === i.href || (i.href !== "/admin/video-library" && pathname.startsWith(i.href))
  );
  const [userVideoToggled, setUserVideoToggled] = useState<boolean | null>(null);

  // Auto-expand if active, unless user explicitly toggled
  const videoOpen = userVideoToggled !== null ? userVideoToggled : isVideoActive;

  // Reset toggle override when navigating away from video section
  useEffect(() => {
    if (!isVideoActive) {
      setUserVideoToggled(null);
    }
  }, [pathname, isVideoActive]);

  // Close mobile drawer on navigation
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleProfileUpdated = (updated: { name: string; avatarUrl: string | null }) => {
    setCurrentUser((prev) => ({
      ...prev,
      name: updated.name,
      avatarUrl: updated.avatarUrl,
    }));
  };

  return (
    <>
      {/* Mobile Header Bar (< 1024px) */}
      <div className="lg:hidden flex items-center justify-between px-4 py-3 bg-[var(--admin-bg,#0B0D13)] border-b border-white/[0.07] text-white z-30 w-full flex-shrink-0 shadow-none">
        <Link href="/admin" className="flex items-center gap-2.5 min-w-0" onClick={() => setMobileOpen(false)}>
          <Image
            src="/logo-webgran-icon.png"
            alt="WebGran"
            width={32}
            height={32}
            priority
            className="w-8 h-8 object-contain shrink-0"
          />
          <span className="font-semibold text-base text-white tracking-tight">
            WebGran
          </span>
          <span className="text-[10px] bg-blue-500/10 text-blue-500 font-bold px-2 py-0.5 rounded-lg border border-blue-500/20 tracking-wider">
            ADMIN
          </span>
        </Link>
        <button
          ref={hamburgerButtonRef}
          id="admin-mobile-menu-trigger"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-expanded={mobileOpen}
          aria-controls="admin-sidebar-drawer"
          aria-label={mobileOpen ? "Fechar menu de navegação" : "Abrir menu de navegação"}
          className="p-1.5 rounded-lg bg-[#15171D] text-zinc-300 hover:text-white border border-white/[0.06] active:scale-95 transition-all cursor-pointer"
        >
          {mobileOpen ? <X className="w-5 h-5 text-blue-500" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Backdrop for Mobile */}
      {mobileOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-200"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar Container: Largura padronizada de 320px (--sidebar-w) */}
      <aside
        id="admin-sidebar-drawer"
        ref={sidebarRef}
        tabIndex={-1}
        aria-label="Navegação Administrativa"
        className={`
          fixed lg:static inset-y-0 left-0 z-50 pt-[env(safe-area-inset-top,0px)] lg:pt-0
          w-[var(--sidebar-w,320px)] max-w-[85vw] lg:max-w-none h-full bg-[var(--admin-bg,#0B0D13)]
          border-0 rounded-none shadow-none
          flex-shrink-0 flex flex-col justify-between overflow-hidden
          transition-transform duration-200 ease-in-out outline-none
          ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
        `}
      >
        {/* Brand Header: Altura padronizada de 112px (--header-h), alinhando a divisória com o portal */}
        <div className="h-[var(--header-h,112px)] min-h-[var(--header-h,112px)] max-h-[var(--header-h,112px)] px-[var(--sidebar-pad-x,28px)] flex items-center justify-between shrink-0 select-none">
          <Link href="/admin" className="flex items-center gap-3 min-w-0" onClick={() => setMobileOpen(false)}>
            <Image
              src="/logo-webgran-icon.png"
              alt="WebGran"
              width={40}
              height={40}
              priority
              className="w-10 h-10 object-contain shrink-0"
            />
            <span className="font-[700] text-[20px] text-white tracking-tight truncate">
              WebGran
            </span>
          </Link>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-blue-500/10 text-blue-500 border border-blue-500/20 rounded-lg tracking-wider uppercase">
              ADMIN
            </span>
            <button
              ref={closeButtonRef}
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-1 rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
              aria-label="Fechar menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Links: Padding lateral de 28px (--sidebar-pad-x) e gap de 4px (--nav-item-gap) */}
        <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-[var(--sidebar-pad-x,28px)] py-4 space-y-[var(--nav-item-gap,4px)] sidebar-scroll focus-visible:outline-none">
          {/* Dashboard (Root Item) */}
          <SidebarNavItem
            href="/admin"
            label="Dashboard"
            isActive={pathname === "/admin"}
            onClick={() => setMobileOpen(false)}
            icon={SolarSpeedometerMiddleIcon}
          />

          {/* ==================================================== */}
          {/* SECTION: BOT */}
          {/* ==================================================== */}
          <div className="mt-[var(--section-label-margin-top,28px)]">
            <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
              <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
                BOT
              </span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>
            <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
              {botItems.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <SidebarNavItem
                    key={item.href}
                    href={item.href}
                    label={item.label}
                    isActive={isActive}
                    onClick={() => setMobileOpen(false)}
                    icon={item.icon}
                  />
                );
              })}
            </div>
          </div>

          {/* ==================================================== */}
          {/* SECTION: VENDAS */}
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
                    label={item.label}
                    isActive={isActive}
                    onClick={() => setMobileOpen(false)}
                    icon={item.icon}
                  />
                );
              })}
            </div>
          </div>

          {/* ==================================================== */}
          {/* SECTION: PLATAFORMA */}
          {/* ==================================================== */}
          <div className="mt-[var(--section-label-margin-top,28px)]">
            <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
              <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
                PLATAFORMA
              </span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>
            <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
              {platformItems.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <SidebarNavItem
                    key={item.href}
                    href={item.href}
                    label={item.label}
                    isActive={isActive}
                    onClick={() => setMobileOpen(false)}
                    icon={item.icon}
                  />
                );
              })}

              {/* Submenu Expansível: Biblioteca de Vídeos */}
              <div className="space-y-[var(--nav-item-gap,4px)]">
                <SidebarNavItem
                  label="Biblioteca de Vídeos"
                  isActive={isVideoActive}
                  icon={SolarVideoLibraryIcon}
                  onClick={() => setUserVideoToggled(!videoOpen)}
                  className={`w-full flex items-center justify-between gap-3 px-3 h-[var(--nav-item-h,44px)] min-h-[var(--nav-item-h,44px)] rounded-[var(--nav-radius,12px)] text-[var(--nav-font,15px)] font-medium text-left transition-all duration-150 cursor-pointer ${
                    isVideoActive ? "bg-blue-500/10 text-white font-medium" : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  {videoOpen ? (
                    <ChevronUp className="w-4 h-4 shrink-0 text-zinc-400 transition-transform duration-150 ml-1.5" strokeWidth={1.8} />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0 text-zinc-500 transition-transform duration-150 ml-1.5" strokeWidth={1.8} />
                  )}
                </SidebarNavItem>

                {videoOpen && (
                  <div className="relative pl-6 space-y-[var(--nav-item-gap,4px)] my-1">
                    {videoLibraryItems.map((item, index) => {
                      const isActive = pathname === item.href || (item.href !== "/admin/video-library" && pathname.startsWith(item.href));
                      const isLast = index === videoLibraryItems.length - 1;

                      return (
                        <div key={item.href} className="relative flex items-center">
                          <svg className="absolute -left-3.5 top-0 bottom-0 w-4 h-full pointer-events-none" overflow="visible">
                            <line x1="0" y1="0" x2="0" y2={isLast ? "16" : "100%"} stroke="rgba(255,255,255,0.12)" strokeWidth="1.25" />
                            <path d="M 0 0 V 8 Q 0 16 6 16 H 12" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1.25" strokeLinecap="round" />
                          </svg>

                          <SidebarNavItem
                            href={item.href}
                            label={item.label}
                            isActive={isActive}
                            onClick={() => setMobileOpen(false)}
                            icon={item.icon}
                            iconSize={17}
                            iconClassName={`w-[17px] h-[17px] shrink-0 transition-colors ${isActive ? "text-blue-500" : "text-zinc-400"}`}
                            className={`w-full flex items-center gap-3 px-3 py-2 min-h-[40px] rounded-[10px] text-[14px] font-medium transition-all duration-150 relative ${
                              isActive
                                ? "bg-blue-500/10 text-white font-medium"
                                : "bg-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-white"
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Temas */}
              <SidebarNavItem
                href="/admin/themes"
                label="Temas"
                isActive={pathname === "/admin/themes"}
                onClick={() => setMobileOpen(false)}
                icon={SolarPaletteRoundIcon}
              />
            </div>
          </div>

          {/* ==================================================== */}
          {/* SECTION: CONTA */}
          {/* ==================================================== */}
          <div className="mt-[var(--section-label-margin-top,28px)]">
            <div className="px-1 pb-2 flex items-center gap-2.5 select-none">
              <span className="text-[10px] font-medium uppercase tracking-[0.05em] text-slate-400 shrink-0">
                CONTA
              </span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>
            <div className="space-y-[var(--nav-item-gap,4px)] mt-1">
              {/* Configurações */}
              <SidebarNavItem
                href="/admin/settings"
                label="Configurações"
                isActive={pathname === "/admin/settings"}
                onClick={() => setMobileOpen(false)}
                icon={SolarSettingsIcon}
              />

              {/* Store Access Button for Platform Owner */}
              <SidebarNavItem
                href="/seller"
                label="Painel do Vendedor"
                onClick={() => setMobileOpen(false)}
                icon={SolarShop2Icon}
                accent="emerald"
                iconClassName="w-5 h-5 text-emerald-400 group-hover:scale-105 transition-all shrink-0"
                className="
                  flex items-center gap-3 px-3 h-[var(--nav-item-h,44px)] min-h-[var(--nav-item-h,44px)] rounded-[var(--nav-radius,12px)] text-[var(--nav-font,15px)] font-medium
                  text-emerald-400 bg-emerald-500/[0.08] hover:bg-emerald-500/[0.15] hover:text-emerald-300 border border-emerald-500/20 hover:border-emerald-500/35
                  transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 group
                "
              />
            </div>
          </div>
        </nav>

        {/* User Footer Card: Fixo na parte inferior com px padronizado */}
        <div className="px-[var(--sidebar-pad-x,28px)] py-4 border-t border-white/[0.06] bg-[var(--admin-bg,#0B0D13)] shrink-0">
          <div
            onClick={() => setProfileModalOpen(true)}
            className="flex items-center justify-between p-3 rounded-[12px] bg-[#0F1014] hover:bg-[#15171D] border border-white/[0.06] hover:border-white/15 transition-all cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              {currentUser?.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name || "Avatar"}
                  className="w-[38px] h-[38px] rounded-xl object-cover shrink-0 border border-blue-500/30 bg-[#0E0E12]"
                />
              ) : (
                <div className="w-[38px] h-[38px] rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold text-[14px] shrink-0 border border-white/20">
                  {currentUser?.name?.[0]?.toUpperCase() || "A"}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold text-white truncate group-hover:text-blue-300 transition-colors leading-tight">
                  {currentUser?.name || "Administrador"}
                </p>
                <p className="text-[12px] text-zinc-400 truncate mt-0.5 leading-tight">
                  {currentUser?.email || "admin@webgran.online"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0 ml-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setProfileModalOpen(true);
                }}
                title="Editar Perfil"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-blue-500 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <UserCog className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  signOut({ callbackUrl: "/login" });
                }}
                title="Sair"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Admin Profile Modal */}
      {profileModalOpen && (
        <AdminProfileModal
          user={currentUser}
          onClose={() => setProfileModalOpen(false)}
          onSave={handleProfileUpdated}
        />
      )}
    </>
  );
}

// ====================================================
// ADMIN PROFILE EDIT MODAL
// ====================================================

interface AdminProfileModalProps {
  user: AdminUser;
  onClose: () => void;
  onSave: (updated: { name: string; avatarUrl: string | null }) => void;
}

function AdminProfileModal({ user, onClose, onSave }: AdminProfileModalProps) {
  const [name, setName] = useState(user.name || "");
  const [previewUrl, setPreviewUrl] = useState<string | null>(user.avatarUrl || null);
  const [avatarChanged, setAvatarChanged] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, onClose]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check MIME type
    const validMimes = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
    if (!validMimes.includes(file.type)) {
      setErrorMsg("Formato inválido. Use apenas PNG, JPEG ou WebP.");
      return;
    }

    // Check size limit: 5MB
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("A imagem selecionada excede o limite máximo de 5MB.");
      return;
    }

    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      setPreviewUrl(result);
      setAvatarChanged(true);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setPreviewUrl(null);
    setAvatarChanged(true);
    setErrorMsg(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();

    if (!trimmed) {
      setErrorMsg("O nome de exibição é obrigatório.");
      return;
    }
    if (trimmed.length < 2 || trimmed.length > 80) {
      setErrorMsg("O nome deve ter entre 2 e 80 caracteres.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const payload: { name: string; avatarUrl?: string | null } = {
        name: trimmed,
      };

      if (avatarChanged) {
        payload.avatarUrl = previewUrl; // data URL or null
      }

      const res = await fetch("/api/admin/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Erro ao salvar perfil.");
      }

      setSuccessMsg("Perfil atualizado com sucesso!");
      onSave({
        name: data.user.name,
        avatarUrl: data.user.avatarUrl,
      });

      // Also dispatch a custom window event for instant update across tabs/components
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("webgran-admin-profile-updated", { detail: data.user }));
      }

      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      console.error("[Admin Profile Save Error]:", err);
      setErrorMsg(err.message || "Erro de conexão ao salvar alterações.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
        onClick={() => !isSaving && onClose()}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-md bg-[#0F1014] border border-white/[0.08] rounded-2xl shadow-2xl overflow-hidden z-10 animate-in fade-in-0 zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-[#0F1014]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500">
              <UserCog className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Perfil Administrativo</h2>
              <p className="text-[11px] text-zinc-400">Gerencie seus dados e foto de perfil</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Error & Success Feedback */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Avatar Section */}
          <div className="flex items-center gap-4 p-3 rounded-xl bg-[#15171D] border border-white/[0.06]">
            <div className="relative shrink-0">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Pré-visualização do Avatar"
                  className="w-14 h-14 rounded-full object-cover border-2 border-blue-500/50 bg-[#0E0E12] shadow-md"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-blue-600 flex items-center justify-center text-white font-black text-xl border-2 border-blue-400/40 shadow-md">
                  {name?.[0]?.toUpperCase() || "A"}
                </div>
              )}
            </div>

            <div className="space-y-1.5 flex-1 min-w-0">
              <span className="text-xs font-semibold text-white block">Foto de Perfil</span>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSaving}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 transition-all shadow-xs cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Alterar</span>
                </button>

                {previewUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={isSaving}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white/5 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 border border-white/[0.08] hover:border-red-500/20 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover</span>
                  </button>
                )}
              </div>
              <span className="text-[10px] text-zinc-400 block">
                PNG, JPEG ou WebP (máx. 5MB)
              </span>
            </div>
          </div>

          {/* Display Name Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-300 block">
              Nome de Exibição <span className="text-blue-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Luiz Fernando"
              maxLength={80}
              required
              disabled={isSaving}
              className="w-full px-3 py-2 bg-[#15171D] border border-white/[0.08] focus:border-blue-500 text-white text-xs rounded-xl focus:outline-none transition-all placeholder:text-zinc-400 disabled:opacity-50"
            />
          </div>

          {/* Email (Read-Only) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-300 block">
                E-mail
              </label>
              <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                <Lock className="w-2.5 h-2.5" />
                Somente leitura
              </span>
            </div>
            <input
              type="email"
              value={user.email || ""}
              readOnly
              disabled
              className="w-full px-3 py-2 bg-[#15171D] border border-white/[0.04] text-zinc-400 text-xs rounded-xl cursor-not-allowed select-none"
            />
          </div>

          {/* Role & ID (Read-Only Info) */}
          <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Nível de Permissão:</span>
            <span className="font-semibold text-blue-500 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
              Super Administrador WebGran
            </span>
          </div>

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/5 transition-all cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
