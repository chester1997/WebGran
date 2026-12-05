"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Renderiza o conteúdo direto no <body>, fora do layout do painel.
 * Evita que modais "fixed" fiquem presos/cortados dentro do conteúdo
 * (ancestral com transform, filter ou overflow).
 */
export function BodyPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só marca que já está no navegador
    setMounted(true);
  }, []);
  if (!mounted) return null;
  return createPortal(<div className="relative z-[200]">{children}</div>, document.body);
}
