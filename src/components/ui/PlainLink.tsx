import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * Link das lojas (Mini App e Loja Web): só busca a página quando a pessoa toca.
 *
 * O <Link> do Next pré-carrega toda página cujo link aparece na tela. Numa vitrine isso são
 * dezenas de requisições por visita, cobradas pela Vercel, para páginas que ninguém abriu.
 */
export default function PlainLink(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
