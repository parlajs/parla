import type { Select, Token } from '@messageformat/parser';

/** Characters the parser would misread, each replaced by a mark of the same length. */
export interface Marks {
  /** A quoted `<`, kept until tags are split. */
  readonly lt: string;
  readonly open: string;
  readonly close: string;
  readonly hash: string;
  /** A quote's own apostrophe, which the parser must not see. */
  readonly quote: string;
  /** `=-`, written twice: the parser takes only `=` and digits as a key. */
  readonly minus: string;
}

/** Private-use characters the message does not contain, so no text reads as a mark. */
export function marksFor(source: string): Marks {
  const free: Array<string> = [];
  // U+E000 to U+F8FF
  for (let code = 57_344; free.length < 6; code += 1) {
    if (code > 63_743) {
      throw new Error('ICU a message with every private-use character is not supported');
    }
    const char = String.fromCodePoint(code);
    if (!source.includes(char)) {
      free.push(char);
    }
  }
  const [lt = '', open = '', close = '', hash = '', quote = '', minus = ''] = free;
  return { lt, open, close, hash, quote, minus };
}

/** `=-1 {…}`, a negative exact key, as a key the parser takes; `unmarkTokens` makes it `-1`. */
export const markNegativeKeys = (source: string, { minus }: Marks): string =>
  source.replaceAll(/[=]-(?=\d)/g, `${minus}${minus}`);

/** The text each mark stands for, `<` too unless `tags`. */
export function unmark(text: string, marks: Marks, { tags = false } = {}): string {
  const { lt, open, close, hash, quote, minus } = marks;
  const out = text
    .replaceAll(`${minus}${minus}`, '=-')
    .replaceAll(open, '{')
    .replaceAll(close, '}')
    .replaceAll(hash, '#')
    .replaceAll(quote, '');
  return tags ? out : out.replaceAll(lt, '<');
}

/** `{=-1}` is no argument: only a key may hold `=-`. */
function name(text: string, marks: Marks): string {
  if (text.includes(marks.minus)) {
    throw new Error(`ICU "${unmark(text, marks)}" is not a name`);
  }
  return text;
}

/** A negative exact key as the converter writes `=1`, without its `=`. */
function key(select: Select, text: string, { minus }: Marks): string {
  if (!text.startsWith(minus)) {
    return text;
  }
  if (select.type === 'select') {
    throw new Error(`ICU select of "${select.arg}" takes no number "=-${text.slice(2)}"`);
  }
  return `-${text.slice(2)}`;
}

/** The tokens with their text unmarked, but for `<`. */
export function unmarkTokens(tokens: ReadonlyArray<Token>, marks: Marks): Array<Token> {
  const text = (value: string): string => unmark(value, marks, { tags: true });
  return tokens.map((token): Token => {
    if ('cases' in token) {
      return {
        ...token,
        arg: name(token.arg, marks),
        cases: token.cases.map((c) => ({
          ...c,
          key: key(token, c.key, marks),
          tokens: unmarkTokens(c.tokens, marks),
        })),
      };
    }
    if (token.type === 'function') {
      return {
        ...token,
        arg: name(token.arg, marks),
        key: name(token.key, marks),
        ...(token.param && { param: unmarkTokens(token.param, marks) }),
      };
    }
    if (token.type === 'argument') {
      return { ...token, arg: name(token.arg, marks) };
    }
    return token.type === 'content' ? { ...token, value: text(token.value) } : token;
  });
}
