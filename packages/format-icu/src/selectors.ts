import type { Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

/** A select's argument, as `selectKeys` keys it: a plural's finds none. */
const selectOf = ({ type, arg }: { type: string; arg: string }): string =>
  JSON.stringify([type, arg]);

/** The keys of every select, by `selectOf`. */
function selectKeys(
  tokens: ReadonlyArray<Token>,
  out = new Map<string, Set<string>>(),
): Map<string, Set<string>> {
  for (const token of tokens) {
    if ('cases' in token) {
      if (token.type === 'select') {
        const keys = out.get(selectOf(token)) ?? new Set();
        out.set(selectOf(token), keys);
        for (const c of token.cases) {
          keys.add(c.key);
        }
      }
      for (const c of token.cases) {
        selectKeys(c.tokens, out);
      }
    }
  }
  return out;
}

/** The converter multiplies selectors; five plurals of Arabic's six forms make 7,776 variants. */
const MAX_VARIANTS = 10_000;

export interface Split {
  readonly tokens: Array<Token>;
  /** Each alias's argument. */
  readonly aliases: ReadonlyMap<string, string>;
}

/**
 * The converter joins the selectors of one argument, and drops a case's text under a key only another
 * has: a select takes the others' keys as its `other`, and one still apart in keys, type or offset
 * reads an alias of the argument.
 */
export function splitSelectors(tokens: ReadonlyArray<Token>): Split {
  const keys = selectKeys(tokens);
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
      const others = token.cases.filter((c) => c.key === 'other');
      const added = [...(keys.get(selectOf(token)) ?? [])]
        .filter((key) => !own.has(key))
        .flatMap((key) => others.map((c) => ({ ...c, key })));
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
        if (variants > MAX_VARIANTS) {
          throw new Error(
            `ICU plurals and selects multiply to over ${MAX_VARIANTS} variants: split the message`,
          );
        }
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
