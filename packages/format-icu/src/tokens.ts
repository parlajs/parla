import type { Token } from '@messageformat/parser';

// The parser's own quoting: what is left of a text has no `{`.
const QUOTED = /''|'[{}#](?:[^']|'')*'(?!')/gu;

/** Throws on what ICU rejects and the parser takes: a lone `{` as text, a selector with no `other`. */
export function check(tokens: ReadonlyArray<Token>): void {
  for (const token of tokens) {
    if (token.type === 'content') {
      if (token.ctx.text.replaceAll(QUOTED, '').includes('{')) {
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

/** `{n}` in a plural of `n` with an offset is a plain number: the converter takes it for `#`. */
export function keepNumbers(tokens: ReadonlyArray<Token>, offset?: string): Array<Token> {
  return tokens.map((token) => {
    if (token.type === 'argument' && token.arg === offset) {
      return { type: 'function', arg: token.arg, key: 'number', ctx: token.ctx };
    }
    if ('cases' in token) {
      const own = token.pluralOffset ? token.arg : offset;
      return {
        ...token,
        cases: token.cases.map((c) => ({ ...c, tokens: keepNumbers(c.tokens, own) })),
      };
    }
    return token;
  });
}

/** A content's text as read outside a plural, where `'#` quotes nothing. */
function outsidePlural(raw: string): string {
  return raw.replaceAll(QUOTED, (quoted) => {
    if (quoted === "''") {
      return "'";
    }
    if (quoted[1] !== '#') {
      return quoted.slice(1, -1).replaceAll("''", "'");
    }
    if (/[{}]|''/.test(quoted)) {
      throw new Error(`ICU '# quotes nothing in a select: "${quoted}"`);
    }
    return quoted;
  });
}

/** A select's cases are text, `#` too: the parser, not strict, reads a plural's `#` in them. */
export function selectHashes(tokens: ReadonlyArray<Token>, text = false): Array<Token> {
  return tokens.map((token): Token => {
    if ('cases' in token) {
      const inner = token.type === 'select';
      return {
        ...token,
        cases: token.cases.map((c) => ({ ...c, tokens: selectHashes(c.tokens, inner) })),
      };
    }
    if (token.type === 'function' && token.param) {
      return { ...token, param: selectHashes(token.param, text) };
    }
    if (!text) {
      return token;
    }
    if (token.type === 'octothorpe') {
      return { type: 'content', value: '#', ctx: token.ctx };
    }
    return token.type === 'content' ? { ...token, value: outsidePlural(token.ctx.text) } : token;
  });
}
