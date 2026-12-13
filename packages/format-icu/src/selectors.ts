import type { Select, SelectCase, Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { caseFor } from './nested.ts';
import { limitVariants } from './variants.ts';

/** Selectors the converter could read as one, but for their keys. */
const groupOf = ({ type, arg, pluralOffset }: Select): string =>
  JSON.stringify([type, arg, pluralOffset]);

/** Every selector within `tokens`, by `groupOf`. */
function groups(
  tokens: ReadonlyArray<Token>,
  out = new Map<string, Array<Select>>(),
): Map<string, Array<Select>> {
  for (const token of tokens) {
    if ('cases' in token) {
      const group = out.get(groupOf(token)) ?? [];
      out.set(groupOf(token), group);
      group.push(token);
      for (const c of token.cases) {
        groups(c.tokens, out);
      }
    }
  }
  return out;
}

/** The keys of each group whose selectors all read every one of them as they would alone. */
function sharedKeys(tokens: ReadonlyArray<Token>): Map<string, Array<string>> {
  const out = new Map<string, Array<string>>();
  for (const [group, selectors] of groups(tokens)) {
    const keys = [...new Set(selectors.flatMap((s) => s.cases.map((c) => c.key)))];
    if (selectors.every((s) => keys.every((key) => caseFor(s, key)))) {
      out.set(group, keys);
    }
  }
  return out;
}

export interface Split {
  readonly tokens: Array<Token>;
  /** Each alias's argument. */
  readonly aliases: ReadonlyMap<string, string>;
}

/**
 * The converter joins the selectors of one argument, and drops a case's text under a key only another
 * has: each takes the others' keys as the case it would read, and one still apart in keys, where a
 * locale decides that case, or in type or offset, reads an alias of the argument.
 */
export function splitSelectors(tokens: ReadonlyArray<Token>): Split {
  const shared = sharedKeys(tokens);
  const names = new Map<string, string>();
  const aliases = new Map<string, string>();
  const named = new Set<string>();
  let variants = 1;
  const walk = (list: ReadonlyArray<Token>): Array<Token> =>
    list.map((token): Token => {
      if (!('cases' in token)) {
        return token;
      }
      const own = new Set(token.cases.map((c) => c.key));
      const added = (shared.get(groupOf(token)) ?? [])
        .filter((key) => !own.has(key))
        .map((key) => ({ ...(caseFor(token, key) as SelectCase), key }));
      const cases = [...token.cases, ...added];
      const id = JSON.stringify([
        token.type,
        token.arg,
        token.pluralOffset,
        cases.map((c) => c.key).sort(),
      ]);
      let name = names.get(id);
      if (name === undefined) {
        // A space: no argument's name has one.
        name = named.has(token.arg) ? `${token.arg} ${names.size}` : token.arg;
        named.add(token.arg);
        names.set(id, name);
        if (name !== token.arg) {
          aliases.set(name, token.arg);
        }
        // Before the converter writes a message's text once per variant.
        variants *= new Set(cases.map((c) => c.key)).size;
        limitVariants(variants);
      }
      return { ...token, arg: name, cases: cases.map((c) => ({ ...c, tokens: walk(c.tokens) })) };
    });
  return { tokens: walk(tokens), aliases };
}

/** An alias reads its argument, declared first so that it takes none of the argument's options. */
export function unalias(msg: Model.Message, aliases: ReadonlyMap<string, string>): Model.Message {
  const locals: Array<Model.Declaration> = [];
  const declarations: Array<Model.Declaration> = [];
  for (const d of msg.declarations) {
    const arg = aliases.get(d.name);
    if (arg === undefined) {
      declarations.push(d);
    } else {
      const value = { ...d.value, arg: { type: 'variable', name: arg } } as const;
      locals.push({ type: 'local', name: d.name, value });
    }
  }
  return { ...msg, declarations: [...locals, ...declarations] };
}
