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
    // Members are checked only for keys new to the party: each for every key made a party quadratic.
    const party = list.find(
      ({ keys, members }) =>
        [...keys].every((key) => caseFor(s, key)) &&
        own.every((key) => keys.has(key) || members.every((m) => caseFor(m, key))),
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
  const ids = new Map<ReadonlySet<string>, string>();
  // Once per selector: `walk` meets one again in each copy.
  const named = new Map<Select, { name: string; keys: Array<string> }>();
  let variants = 1;
  const nameOf = (token: Select): { name: string; keys: Array<string> } => {
    const found = named.get(token);
    if (found) {
      return found;
    }
    const party = shared.get(token) as ReadonlySet<string>;
    // Its own keys first, then its party's.
    const keys = [...new Set([...token.cases.map((c) => c.key), ...party])];
    const id = ids.get(party) ?? JSON.stringify([groupOf(token), [...party].sort()]);
    ids.set(party, id);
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
    named.set(token, { name, keys });
    return { name, keys };
  };
  // `fixed` holds the key each name on the path read: one within reads it too, so takes only that case.
  const walk = (list: ReadonlyArray<Token>, fixed: ReadonlyMap<string, string>): Array<Token> =>
    list.map((token): Token => {
      if (!('cases' in token)) {
        return token;
      }
      const { name, keys } = nameOf(token);
      const fixedKey = fixed.get(name);
      const cases = (fixedKey === undefined ? keys : [fixedKey]).map((key) => {
        const c = caseFor(token, key) as SelectCase;
        return { ...c, key, tokens: walk(c.tokens, new Map(fixed).set(name, key)) };
      });
      return { ...token, arg: name, cases };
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
