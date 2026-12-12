/** Characters the parser would misread, each replaced by a mark of the same length. */
export interface Marks {
  readonly lt: string;
  readonly open: string;
  readonly close: string;
  readonly hash: string;
  /** A quote's own apostrophe, which the parser must not see. */
  readonly quote: string;
}

/** Private-use characters the message does not contain, so no text reads as a mark. */
export function marksFor(source: string): Marks {
  const free: Array<string> = [];
  for (let code = 0xe0_00; free.length < 5; code += 1) {
    const char = String.fromCodePoint(code);
    if (!source.includes(char)) {
      free.push(char);
    }
  }
  const [lt = '', open = '', close = '', hash = '', quote = ''] = free;
  return { lt, open, close, hash, quote };
}

/** The text each mark stands for. */
export const unmark = (text: string, { lt, open, close, hash, quote }: Marks): string =>
  text
    .replaceAll(lt, '<')
    .replaceAll(open, '{')
    .replaceAll(close, '}')
    .replaceAll(hash, '#')
    .replaceAll(quote, '');
