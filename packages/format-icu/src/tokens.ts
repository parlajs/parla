import type { Select, Token } from '@messageformat/parser';

/**
 * Throws on what ICU rejects and the parser takes: a lone `{` as text, a selector with no `other` or
 * with a key twice, and an exact key FormatJS never matches, such as `=01`.
 */
export function check(tokens: ReadonlyArray<Token>): void {
  for (const token of tokens) {
    if (token.type === 'content') {
      if (token.value.includes('{')) {
        throw new Error(`ICU "{" opens no argument: write {name}, or '{' for the character`);
      }
    } else if ('cases' in token) {
      if (!token.cases.some((c) => c.key === 'other')) {
        throw new Error(`ICU ${token.type} of "${token.arg}" has no "other"`);
      }
      const twice = token.cases.find((c, i) => token.cases.findIndex((d) => d.key === c.key) !== i);
      if (twice) {
        throw new Error(`ICU ${token.type} of "${token.arg}" has "${twice.key}" twice`);
      }
      // FormatJS matches `=${value}`, which has no leading zero.
      const padded = token.cases.find((c) => /^=0\d/.test(c.key));
      if (padded) {
        throw new Error(
          `ICU "${padded.key}" is no key: write "${padded.key.replace(/^=0+(?=\d)/, '=')}"`,
        );
      }
      for (const c of token.cases) {
        check(c.tokens);
      }
    }
  }
}

/** Every selector within `tokens`. */
export function selectorsIn(tokens: ReadonlyArray<Token>, out: Array<Select> = []): Array<Select> {
  for (const token of tokens) {
    if ('cases' in token) {
      out.push(token);
      for (const c of token.cases) {
        selectorsIn(c.tokens, out);
      }
    }
  }
  return out;
}

/** `{n}` is plain where a plural of `n` has an offset: the converter's `.input` offsets every one. */
export function keepNumbers(
  tokens: ReadonlyArray<Token>,
  offset: ReadonlySet<string> = new Set(
    selectorsIn(tokens)
      .filter((s) => s.pluralOffset)
      .map((s) => s.arg),
  ),
): Array<Token> {
  return tokens.map((token) => {
    if (token.type === 'argument' && offset.has(token.arg)) {
      return { type: 'function', arg: token.arg, key: 'number', ctx: token.ctx };
    }
    if ('cases' in token) {
      return {
        ...token,
        cases: token.cases.map((c) => ({ ...c, tokens: keepNumbers(c.tokens, offset) })),
      };
    }
    return token;
  });
}
