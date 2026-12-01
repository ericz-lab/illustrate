/**
 * Where each picture goes in the article: the article split into top-level Markdown blocks, and
 * each shot placed after the block whose text starts with its `after` words (plan.json).
 */
/** Top-level blocks: a heading alone, a fenced block whole, otherwise lines up to a blank line. */
export function blocks(src: string): string[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let cur: string[] = [];
  const flush = () => {
    if (cur.length) out.push(cur.join("\n"));
    cur = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) {
      flush();
      const fence = [line];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i]!)) fence.push(lines[i++]!);
      if (i < lines.length) fence.push(lines[i]!);
      out.push(fence.join("\n"));
      continue;
    }
    if (!line.trim()) flush();
    else if (/^#{1,6}\s/.test(line)) {
      flush();
      out.push(line);
    } else cur.push(line);
  }
  flush();
  return out;
}
/** Text for matching: Markdown marks, links' targets, spaces and quotes gone. */
export const plain = (s: string) =>
  s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_`~#>\s"'“”‘’「」]/g, "")
    .toLowerCase();
/** For each shot, the index of the block it follows; -1 when not found. */
export function placeShots(bs: string[], shots: { n: number; after: string }[]): Map<number, number> {
  const texts = bs.map(plain);
  const at = new Map<number, number>();
  for (const s of shots) {
    const a = plain(s.after);
    let i = a ? texts.findIndex((x) => x.startsWith(a)) : -1;
    if (i < 0 && a.length >= 3) i = texts.findIndex((x) => x.includes(a.slice(0, Math.min(12, a.length))));
    at.set(s.n, i);
  }
  return at;
}

