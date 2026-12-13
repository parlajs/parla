import { mf1ToMessageData } from '@messageformat/icu-messageformat-1';
import type { Select, SelectCase, Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { groupOf } from './nested.ts';
import { selectorsIn } from './tokens.ts';

type Part = Model.Pattern[number];
type Key = Model.Variant['keys'][number];

/** `tokens`' selectors alone. */
const bare = (tokens: ReadonlyArray<Token>): Array<Token> =>
  tokens
    .filter((token) => 'cases' in token)
    .map((s) => ({ ...s, cases: s.cases.map((c) => ({ ...c, tokens: bare(c.tokens) })) }));

/** A case's key as the converter writes it in a variant. */
function variantKey(s: Select, key: string): string {
  if (key === 'other') {
    return '*';
  }
  return s.type !== 'select' && /^=\d+$/.test(key) ? key.slice(1) : key;
}

/**
 * The converter's message, each variant filled by reading its own path: the converter reads every
 * variant for each token, quadratic in the copies `splitSelectors` adds.
 */
export function convert(tokens: ReadonlyArray<Token>): Model.Message {
  const msg = mf1ToMessageData(bare(tokens));
  if (msg.type === 'message') {
    return mf1ToMessageData(tokens as Array<Token>);
  }
  const parts = new Map<Token, Part>();
  const partOf = (token: Token, plural: string | undefined): Part => {
    // The parser reads `#` only within a plural.
    if (token.type === 'octothorpe') {
      return { type: 'expression', arg: { type: 'variable', name: plural as string } };
    }
    let part = parts.get(token);
    if (part === undefined) {
      part = (mf1ToMessageData([token]) as Model.PatternMessage).pattern[0] as Part;
      parts.set(token, part);
    }
    return part;
  };
  // The converter's selectors, in the order it first meets them.
  const index = new Map<string, number>();
  for (const s of selectorsIn(tokens)) {
    index.set(groupOf(s), index.get(groupOf(s)) ?? index.size);
  }
  // Read once: per variant, siblings of one name made conversion cubic.
  const selectors = new Map<Select, { at: number; cases: Map<string, SelectCase> }>();
  const selectorOf = (s: Select): { at: number; cases: Map<string, SelectCase> } => {
    let found = selectors.get(s);
    if (found === undefined) {
      const cases = new Map(s.cases.map((c) => [variantKey(s, c.key), c]));
      found = { at: index.get(groupOf(s)) as number, cases };
      selectors.set(s, found);
    }
    return found;
  };
  const valueOf = (keys: ReadonlyArray<Key>): Array<Part> => {
    const out: Array<Part> = [];
    const fill = (list: ReadonlyArray<Token>, plural?: string): void => {
      for (const token of list) {
        if ('cases' in token) {
          const { at, cases } = selectorOf(token);
          const key = keys[at] as Key;
          // `splitSelectors` gives each selector every key of its name, or the one its path took.
          const c = cases.get(key.type === '*' ? '*' : key.value) as SelectCase;
          fill(c.tokens, token.type === 'select' ? plural : token.arg);
        } else {
          // Kept apart: `normalize` reads tags in each text, as `<` and `b>` of two cases form none.
          out.push(partOf(token, plural));
        }
      }
    };
    fill(tokens);
    return out;
  };
  return { ...msg, variants: msg.variants.map((v) => ({ ...v, value: valueOf(v.keys) })) };
}
