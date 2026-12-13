import type { Select, SelectCase, Token } from '@messageformat/parser';

import { limitVariants } from './variants.ts';

/** Selectors the converter joins into one. */
const alike = (a: Select, b: Select): boolean =>
  a.type === b.type && a.arg === b.arg && a.pluralOffset === b.pluralOffset;

/** Selectors like `plural` that `token` holds can join it: past another plural, `#` would read that one. */
const opens = (plural: Select, token: Token): token is Select =>
  'cases' in token && (token.type === 'select' || alike(plural, token));

/** Whether a selector like `plural` is within `tokens`. */
const holds = (plural: Select, tokens: ReadonlyArray<Token>): boolean =>
  tokens.some(
    (token) =>
      opens(plural, token) &&
      (alike(plural, token) || token.cases.some((c) => holds(plural, c.tokens))),
  );

/** The keys of the selectors like `plural` within `tokens`. */
function keysIn(plural: Select, tokens: ReadonlyArray<Token>, out: Set<string>): Set<string> {
  for (const token of tokens) {
    if (opens(plural, token)) {
      for (const c of token.cases) {
        if (alike(plural, token)) {
          out.add(c.key);
        }
        keysIn(plural, c.tokens, out);
      }
    }
  }
  return out;
}

/** The case `plural` reads where one or more keys read `key`; none where the locale decides. */
export function caseFor(plural: Select, key: string): SelectCase | undefined {
  const own = plural.cases.find((c) => c.key === key);
  // `other` stands for a missing `=n` only where no category may take n first.
  const open = !key.startsWith('=') || plural.cases.every((c) => /^=|^other$/.test(c.key));
  return own ?? (open ? plural.cases.find((c) => c.key === 'other') : undefined);
}

/** `tokens` where selectors like `plural` read `key`: each becomes the case it reads. */
function under(
  { plural, key }: { plural: Select; key: string },
  tokens: ReadonlyArray<Token>,
): Array<Token> | undefined {
  const out: Array<Token> = [];
  for (const token of tokens) {
    if (!opens(plural, token)) {
      out.push(token);
    } else if (alike(plural, token)) {
      const c = caseFor(token, key);
      const flat = c && under({ plural, key }, c.tokens);
      if (!flat) {
        return undefined;
      }
      out.push(...flat);
    } else {
      const cases = token.cases.map((c) => ({ ...c, tokens: under({ plural, key }, c.tokens) }));
      if (cases.some((c) => !c.tokens)) {
        return undefined;
      }
      out.push({ ...token, cases: cases as Array<SelectCase> });
    }
  }
  return out;
}

/** `plural` with every key of the selectors like it within, or none where a locale decides a case. */
function joined(plural: Select): Array<SelectCase> | undefined {
  const cases = [...keysIn(plural, [plural], new Set())].map((key) => {
    const c = caseFor(plural, key);
    return { key, tokens: c && under({ plural, key }, c.tokens) };
  });
  return cases.every((c) => c.tokens) ? (cases as Array<SelectCase>) : undefined;
}

/**
 * A selector that holds selectors like it takes all their keys and reads each as the case they would:
 * aliased, they would multiply variants no value reaches. Kept where a locale decides.
 */
export function joinNested(
  tokens: ReadonlyArray<Token>,
  path: ReadonlyMap<string, number> = new Map(),
): Array<Token> {
  return tokens.map((token) => {
    if (!('cases' in token)) {
      return token;
    }
    const joint = token.cases.some((c) => holds(token, c.tokens)) ? joined(token) : undefined;
    const cases = joint ?? token.cases;
    // Each case copies the selectors within: count variants down the path before they multiply.
    const group = JSON.stringify([token.type, token.arg, token.pluralOffset]);
    const inner = new Map(path).set(group, Math.max(path.get(group) ?? 0, cases.length));
    limitVariants([...inner.values()].reduce((a, b) => a * b, 1));
    return { ...token, cases: cases.map((c) => ({ ...c, tokens: joinNested(c.tokens, inner) })) };
  });
}
