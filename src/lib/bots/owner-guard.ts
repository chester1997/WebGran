import { redirect } from "next/navigation";

export const OWNER_USER_ID = "ead2ec50-ac72-4917-9d9c-1c68de270070";
export const OWNER_EMAIL = "lf49127@gmail.com";

/**
 * Função pura executável tanto no cliente quanto no servidor.
 * Verifica se um determinado objeto de usuário corresponde estritamente à conta do proprietário da WebGran.
 */
export function isOwnerUser(user?: { id?: string; email?: string | null } | null): boolean {
  if (!user || !user.id) return false;
  return (
    user.id === OWNER_USER_ID ||
    (!!user.email && user.email.trim().toLowerCase() === OWNER_EMAIL.trim().toLowerCase())
  );
}

/**
 * Redesign V2 e recursos novos do painel: LIBERADOS para todos os vendedores.
 * Continuam só na conta proprietária (requireOwnerAccount): Automações → Repost e o tema Star do Mini App.
 * Para voltar a restringir tudo ao proprietário, troque para false.
 */
export const PLATFORM_V2_RELEASED = true;

/** O usuário logado vê o Redesign V2 e os recursos liberados? */
export function hasPlatformV2(user?: { id?: string | null; email?: string | null; role?: string | null } | null): boolean {
  if (!user || !user.id) return false;
  return PLATFORM_V2_RELEASED || isOwnerUser({ id: user.id, email: user.email ?? null });
}

/** Página liberada a todos os vendedores (antes só do proprietário): exige login. */
export async function requirePlatformV2Account() {
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPlatformV2(user)) redirect("/seller");
  return user;
}

/** Server Actions liberadas a todos os vendedores: exige login (a loja é sempre a do usuário logado). */
export async function verifyPlatformV2ActionAccess() {
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser();
  if (!user) return { authorized: false as const, error: "Usuário não autenticado." };
  if (!hasPlatformV2(user)) return { authorized: false as const, error: "Recurso ainda não liberado para esta conta." };
  return { authorized: true as const, user };
}

/** Loja Web liberada para todos os vendedores. Para voltar a ser só do proprietário e dos testes, troque para false. */
export const WEB_STORE_RELEASED: boolean = true;

/** Contas que testaram a Loja Web antes da liberação. */
export const WEB_STORE_TESTER_EMAILS = ["saviominisseries@gmail.com", "erikaestevo@gmail.com"];

/** A Loja Web está liberada para esta conta? */
export function canUseWebStore(user?: { id?: string; email?: string | null } | null): boolean {
  return WEB_STORE_RELEASED ? !!user?.id : isWebStorePioneer(user);
}

/**
 * Proprietário e contas do teste da Loja Web. Nelas, produto da "Loja geral" fica fora dos bots; nas demais
 * continua aparecendo em todos os bots, mesmo com a Loja Web liberada (senão sumiria dos bots de quem já vende).
 */
export function isWebStorePioneer(user?: { id?: string; email?: string | null } | null): boolean {
  if (isOwnerUser(user)) return true;
  const email = user?.email?.trim().toLowerCase();
  return !!email && WEB_STORE_TESTER_EMAILS.includes(email);
}

/** Página da Loja Web no painel: sem acesso, volta para /seller. */
export async function requireWebStoreAccount() {
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!canUseWebStore(user)) redirect("/seller");
  return user;
}

/** Server Actions da Loja Web. */
export async function verifyWebStoreActionAccess() {
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser();
  if (!user) return { authorized: false, error: "Usuário não autenticado." };
  if (!canUseWebStore(user)) return { authorized: false, error: "A Loja Web ainda está em fase de testes." };
  return { authorized: true, user };
}

/**
 * Validador de rota / página Server-Side.
 * Redireciona para /login caso não autenticado, ou para /seller se não for a conta do proprietário.
 */
export async function requireOwnerAccount() {
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (!isOwnerUser(user)) {
    redirect("/seller");
  }

  return user;
}

/**
 * Validador para Server Actions e rotas de API.
 * Retorna estado de autorização explícito sem redirecionamentos automáticos.
 */
export async function verifyOwnerActionAccess() {
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser();
  if (!user) {
    return { authorized: false, error: "Usuário não autenticado." };
  }

  if (!isOwnerUser(user)) {
    return { authorized: false, error: "Acesso restrito ao proprietário da plataforma nesta fase de testes." };
  }

  return { authorized: true, user };
}
