import type { Select, SelectCase, Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { caseFor, groupOf } from './nested.ts';
import { limitVariants } from './variants.ts';

/** Every selector within `tokens`. */
function selectorsIn(tokens: ReadonlyArray<Token>, out: Array<Select> = []): Array<Select> {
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

/** Each selector's keys: its party's, selectors of its group that each read every key as alone. */
function sharedKeys(tokens: ReadonlyArray<Token>): Map<Select, ReadonlySet<string>> {
  const parties = new Map<string, Array<{ keys: Set<string>; members: Array<Select> }>>();
  const out = new Map<Select, ReadonlySet<string>>();
  for (const s of selectorsIn(tokens)) {
    const own = s.cases.map((c) => c.key);
    const list = parties.get(groupOf(s)) ?? [];
    parties.set(groupOf(s), list);
    // Not one party per group: `=2` is the locale's in a plural with `one`, so that one alone would split all.
    const party = list.find(
      ({ keys, members }) =>
        [...keys].every((key) => caseFor(s, key)) &&
        members.every((m) => own.every((key) => keys.has(key) || caseFor(m, key))),
    ) ?? { keys: new Set<string>(), members: [] };
    if (party.members.length === 0) {
      list.push(party);
    }
    party.members.push(s);
    for (const key of own) {
      party.keys.add(key);
    }
    out.set(s, party.keys);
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
  let variants = 1;
  const nameOf = (token: Select, keys: ReadonlyArray<string>): string => {
    const id = JSON.stringify([groupOf(token), [...keys].sort()]);
    let name = names.get(id);
    if (name === undefined) {
      // A space: no argument's name has one.
      name = [...names.values()].includes(token.arg) ? `${token.arg} ${names.size}` : token.arg;
      names.set(id, name);
      if (name !== token.arg) {
        aliases.set(name, token.arg);
      }
      // Before the converter writes a message's text once per variant.
      variants *= keys.length;
      limitVariants(variants);
    }
    return name;
  };
  // `fixed` holds the key each name on the path read: one within reads it too, so takes only that case.
  const walk = (list: ReadonlyArray<Token>, fixed: ReadonlyMap<string, string>): Array<Token> =>
    list.map((token): Token => {
      if (!('cases' in token)) {
        return token;
      }
      const own = new Set(token.cases.map((c) => c.key));
      const party = shared.get(token) as ReadonlySet<string>;
      const keys = [...own, ...[...party].filter((key) => !own.has(key))];
      const name = nameOf(token, keys);
      const key = fixed.get(name);
      const cases = (key === undefined ? keys : [key]).map((k) => ({
        ...(caseFor(token, k) as SelectCase),
        key: k,
      }));
      return {
        ...token,
        arg: name,
        cases: cases.map((c) => ({
          ...c,
          tokens: walk(c.tokens, new Map(fixed).set(name, c.key)),
        })),
      };
    });
  return { tokens: walk(tokens, new Map()), aliases };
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
