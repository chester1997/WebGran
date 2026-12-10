/**
 * Temas do Mini App (Bot → Temas). Sem banco: pode ser usado no servidor e no navegador.
 *
 * - "xds": Tema XDs (liberado para todos)
 * - "v2": Tema Star (antes "Tema V2"; em desenvolvimento: só a conta proprietária). Por enquanto usa as telas do XDs
 *   com o menu de baixo próprio; vai ganhando visual próprio aos poucos.
 * - "natal": Tema Natal (em teste: só a conta proprietária). Usa as telas do Padrão com enfeites (components/themes/natal).
 */
export type MiniAppTheme = "xds" | "v2" | "natal";
export const MINIAPP_THEMES: MiniAppTheme[] = ["xds", "v2", "natal"];

/** Temas que ainda estão em teste (só a conta proprietária pode usar) */
export const OWNER_ONLY_THEMES: MiniAppTheme[] = ["v2", "natal"];

/** Telas do Tema XDs (Home, produto, acessos, Pix): valem para o XDs e para o V2 */
export const usesXdsScreens = (theme: string | null | undefined): boolean => theme === "xds" || theme === "v2";
