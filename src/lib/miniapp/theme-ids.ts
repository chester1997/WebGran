/**
 * Temas do Mini App (Bot → Temas). Sem banco: pode ser usado no servidor e no navegador.
 *
 * - "xds": Tema XDs (liberado para todos)
 * - "v2": Tema Star (antes "Tema V2"; em desenvolvimento: só a conta proprietária). Por enquanto usa as telas do XDs
 *   com o menu de baixo próprio; vai ganhando visual próprio aos poucos.
 */
export type MiniAppTheme = "xds" | "v2";
export const MINIAPP_THEMES: MiniAppTheme[] = ["xds", "v2"];

/** Temas que ainda estão em teste (só a conta proprietária pode usar) */
export const OWNER_ONLY_THEMES: MiniAppTheme[] = ["v2"];

/** Telas do Tema XDs (Home, produto, acessos, Pix): valem para o XDs e para o V2 */
export const usesXdsScreens = (theme: string | null | undefined): boolean => theme === "xds" || theme === "v2";

/**
 * Natal no tema Padrão (components/themes/natal): vale para TODAS as lojas cujo bot usa o Padrão; XDs e Star não mudam.
 * Para encerrar o Natal, basta trocar para false. A conta proprietária desliga só o dela em Bot → Temas (natal.ts).
 */
export const NATAL_ON: boolean = true;

/** Marca do visual no <html>: o tema do bot ou, no Padrão, o Natal enquanto estiver ligado */
export const themeMark = (theme: string | null | undefined, natal: boolean): string | null => theme || (natal ? "natal" : null);
