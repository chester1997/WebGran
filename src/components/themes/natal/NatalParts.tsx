import React from "react";
import { CarouselIconRenderer } from "@/lib/carousel-icons";

/* Peças visuais do tema Natal (Bot → Temas). Imagens em public/miniapp-natal. */
/* eslint-disable @next/next/no-img-element */

const IMG = "/miniapp-natal/";

/** Degradês usados pelos números do Top 15 (uma vez por página) */
export function NatalDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" className="absolute">
      <defs>
        <linearGradient id="wgn-fill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#a30c10" /><stop offset="1" stopColor="#3a0203" /></linearGradient>
        <linearGradient id="wgn-gold" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff3bd" /><stop offset=".4" stopColor="#f0a92e" /><stop offset=".7" stopColor="#ffdf7e" /><stop offset="1" stopColor="#d9861d" /></linearGradient>
        <linearGradient id="wgn-base"><stop stopColor="#4a0305" /><stop offset=".35" stopColor="#d3191d" /><stop offset=".7" stopColor="#9b0c10" /><stop offset="1" stopColor="#3c0203" /></linearGradient>
        <linearGradient id="wgn-snow" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff" /><stop offset="1" stopColor="#bcd0ea" /></linearGradient>
      </defs>
    </svg>
  );
}

/** Título do Top 15: faixa vermelha com presente, neve e gorro */
export function NatalRibbon({ title }: { title: string }) {
  return (
    <div className="relative flex items-center h-[50px] max-w-full min-w-0 pr-10">
      <img src={`${IMG}gift.webp`} alt="" className="relative z-10 w-[42px] shrink-0" />
      <div className="wgn-ribbon relative -ml-3 h-[34px] min-w-0 flex items-center pl-7 pr-14">
        <svg viewBox="196 0 60 18" aria-hidden="true" className="absolute right-7 -top-[10px] w-[60px] h-[18px]">
          <path d="M196 11.500q8-2 14-3q8-4 14-2q8-4 15-3q8-2 13 4l-2 5q-5 2-9 0q-5 4-10 1q-5 2-9 0q-8 2-26-2z" fill="url(#wgn-snow)" />
        </svg>
        <h2 className="wgn-title truncate text-base font-extrabold italic uppercase leading-tight pr-1">{title}</h2>
        <img src={`${IMG}hat.webp`} alt="" className="absolute -right-[18px] -top-[15px] w-[52px] max-w-none" />
      </div>
    </div>
  );
}

/** Título dos outros carrosséis: azevinho com o ícone do carrossel (ou a chama) e linhas de luz */
export function NatalSectionTitle({ title, subtitle, iconName, iconColor }: { title: string; subtitle?: React.ReactNode; iconName?: string | null; iconColor?: string | null }) {
  const custom = iconName && iconName !== "Flame" ? iconName : null;
  return (
    <div className="relative w-full min-w-0 h-[52px] -mx-[var(--miniapp-content-padding-x)]">
      <span className="wgn-line absolute left-6 top-[10px] w-[150px]" />
      <span className="wgn-line absolute left-8 top-[41px] w-[140px]" />
      <img src={`${IMG}${custom ? "holly" : "fire"}.webp`} alt="" className="absolute left-0 -top-[2px] w-[53px]" />
      {custom && (
        <span className="absolute left-[16px] top-[11px] w-[26px] h-[30px] flex items-center justify-center drop-shadow-[0_0_5px_rgba(255,170,60,0.7)]">
          <CarouselIconRenderer iconName={custom} color={iconColor || "#ffc94d"} size={23} />
        </span>
      )}
      <div className="absolute left-[50px] right-3 top-0 h-full flex items-center gap-2.5">
        <h2 className="wgn-title truncate text-[17px] font-extrabold uppercase tracking-tight leading-tight">{title}</h2>
        {subtitle && <span className="shrink-0 text-[11px] text-[#e2b3ac]">{subtitle}</span>}
        <span className="wgn-line flex-1 max-w-[130px]" />
      </div>
    </div>
  );
}

/** Número do Top 15 em pé na base vermelha */
export function NatalNumber({ n }: { n: number }) {
  const two = n > 9;
  const t = { x: 37, y: two ? 60 : 62, textAnchor: "middle" as const, fontWeight: 900, fontSize: two ? 52 : 68, letterSpacing: two ? -3 : 0, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 74 88" aria-hidden="true" className="absolute -left-1.5 bottom-[7px] w-[74px] h-[88px] overflow-visible z-20 pointer-events-none select-none" style={{ fontFamily: "var(--font-inter), var(--font-geist-sans), system-ui, sans-serif" }}>
      <ellipse cx="37" cy="80" rx="31" ry="6" fill="#0008" />
      <path d="M9 64v11c0 3.500 12.500 6.500 28 6.500s28-3 28-6.500V64z" fill="url(#wgn-base)" />
      <path d="M9 75c0 3.500 12.500 6.500 28 6.500s28-3 28-6.500" fill="none" stroke="#e9a03a" strokeWidth=".8" />
      <ellipse cx="37" cy="64" rx="28" ry="6" fill="#7d070b" stroke="url(#wgn-gold)" strokeWidth="1.3" />
      {/* Brilho sem filtro de desfoque: 15 números na tela pesariam em celular simples */}
      <text {...t} fill="none" stroke="#ff9a1f" strokeWidth="15" opacity=".13">{n}</text>
      <text {...t} fill="none" stroke="#ff9a1f" strokeWidth="10" opacity=".2">{n}</text>
      <text {...t} x={39.5} y={t.y + 1.5} fill="#4b0507" stroke="#7a3a08" strokeWidth="6">{n}</text>
      <text {...t} fill="url(#wgn-fill)" stroke="url(#wgn-gold)" strokeWidth="5.500" style={{ paintOrder: "stroke" }}>{n}</text>
      <text {...t} fill="none" stroke="#fff6d0" strokeWidth=".9" opacity=".9">{n}</text>
    </svg>
  );
}

/** Fim da página: árvore, presentes e neve */
export function NatalFooter() {
  return (
    <div className="relative w-full max-w-[460px] mx-auto mt-auto -mb-3 pointer-events-none select-none">
      <img src={`${IMG}arvore.webp`} alt="" loading="lazy" width={797} height={567} className="block w-full h-auto" />
      <p className="absolute left-6 bottom-[36%] text-[30px] leading-[1.05] font-extrabold italic pr-3 wg-brand-rest">
        Feliz
        <br />
        Natal
      </p>
    </div>
  );
}

/** Neve acumulada em cima do menu de baixo */
export function NatalNavSnow() {
  return <img src={`${IMG}neve.webp`} alt="" aria-hidden="true" className="fixed left-0 right-0 mx-auto w-full max-w-md h-[28px] z-30 pointer-events-none select-none" style={{ bottom: "calc(62px + env(safe-area-inset-bottom, 0px))" }} />;
}
