import type { Token } from '@messageformat/parser';

/** Throws on what ICU rejects and the parser takes: a lone `{` as text, a selector with no `other`. */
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
      for (const c of token.cases) {
        check(c.tokens);
      }
    }
  }
}

/** The converter multiplies selectors; five plurals of Arabic's six forms make 7,776 variants. */
const MAX_VARIANTS = 10_000;

/** Each selector's keys, by argument: the converter joins those of one argument. */
function selectorKeys(
  tokens: ReadonlyArray<Token>,
  out = new Map<string, Set<string>>(),
): Map<string, Set<string>> {
  for (const token of tokens) {
    if ('cases' in token) {
      const id = JSON.stringify([token.type, token.arg, token.pluralOffset]);
      const keys = out.get(id) ?? new Set();
      out.set(id, keys);
      for (const c of token.cases) {
        keys.add(c.key);
        selectorKeys(c.tokens, out);
      }
    }
  }
  return out;
}

/** Throws before the converter writes a message's text once per variant. */
export function limitVariants(tokens: ReadonlyArray<Token>): void {
  const count = [...selectorKeys(tokens).values()].reduce((product, { size }) => product * size, 1);
  if (count > MAX_VARIANTS) {
    throw new Error(
      `ICU plurals and selects multiply to over ${MAX_VARIANTS} variants: split the message`,
    );
  }
}

/** The arguments of plurals with an offset. */
function offsetArgs(tokens: ReadonlyArray<Token>, out = new Set<string>()): Set<string> {
  for (const token of tokens) {
    if ('cases' in token) {
      if (token.pluralOffset) {
        out.add(token.arg);
      }
      for (const c of token.cases) {
        offsetArgs(c.tokens, out);
      }
    }
  }
  return out;
}

/** `{n}` is plain where a plural of `n` has an offset: the converter's `.input` offsets every one. */
export function keepNumbers(
  tokens: ReadonlyArray<Token>,
  offset: ReadonlySet<string> = offsetArgs(tokens),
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
