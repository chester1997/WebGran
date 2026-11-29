/** Nome do produto em 1, 2 ou 3 linhas, conforme o tamanho */
export function splitTitle(title: string): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const len = title.trim().length;
  const lines = len <= 16 || words.length < 2 ? 1 : len <= 30 || words.length < 3 ? 2 : 3;
  if (lines === 1) return [title.trim()];
  const target = len / lines;
  const out: string[] = [];
  let cur: string[] = [];
  for (const w of words) {
    const curLen = cur.join(" ").length;
    const remainingLines = lines - out.length;
    if (cur.length > 0 && remainingLines > 1 && curLen + 1 + w.length / 2 > target) {
      out.push(cur.join(" "));
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) out.push(cur.join(" "));
  return out;
}
