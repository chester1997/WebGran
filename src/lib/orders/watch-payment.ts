/**
 * Espera a confirmação de um pagamento sem consultar o servidor à toa.
 *
 * - quem acabou de gerar o Pix vê a confirmação em poucos segundos;
 * - com o passar do tempo as consultas ficam mais espaçadas;
 * - com a tela escondida (a pessoa foi para o app do banco) nada é consultado,
 *   e na volta a consulta é feita na hora.
 */
export function nextPaymentCheckMs(elapsedMs: number): number {
  if (elapsedMs < 2 * 60_000) return 4_000;
  if (elapsedMs < 10 * 60_000) return 10_000;
  return 30_000;
}

/** `check` devolve true quando não precisa mais consultar. Retorna a função que cancela a espera. */
export function watchPayment(check: () => Promise<boolean>): () => void {
  const start = Date.now();
  let stopped = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    clearTimeout(timer);
    if (!stopped && !document.hidden) timer = setTimeout(run, nextPaymentCheckMs(Date.now() - start));
  };
  const run = async () => {
    if (stopped || running) return;
    running = true;
    clearTimeout(timer);
    let done = false;
    try {
      done = await check();
    } catch {
      // sem conexão: tenta de novo na próxima
    }
    running = false;
    if (done) stop();
    else schedule();
  };
  const onVisibility = () => {
    if (document.hidden) clearTimeout(timer);
    else void run();
  };
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
  };

  document.addEventListener("visibilitychange", onVisibility);
  schedule();
  return stop;
}
