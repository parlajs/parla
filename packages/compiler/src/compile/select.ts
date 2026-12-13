import type { Model } from 'messageformat';

import { hasMarkup } from './atoms.ts';
import { factor } from './factor.ts';
import type { ModuleScope } from './scope.ts';
import { choice, single } from './single.ts';
import type { Selector } from './single.ts';

type Keys = ReadonlyArray<ReadonlyArray<string | null>>;

interface Context {
  readonly selectors: ReadonlyArray<Selector>;
  readonly scope: ModuleScope;
}

/** `$.pick`'s call: the index of the best variant of `keys`. */
function pickOf(keys: Keys, { selectors, scope }: Context): string {
  const values = selectors.map((s) => `$.${s.numeric ? 'sn' : 'ss'}(${s.raw}${s.options})`);
  return `$.pick([${values.join(', ')}], ${scope.hoist(JSON.stringify(keys))})`;
}

/** One case per variant. */
function joint(keys: Keys, codes: ReadonlyArray<string>, ctx: Context): string {
  const [only] = ctx.selectors;
  if (only && ctx.selectors.length === 1) {
    return single(
      only,
      keys.map(([key = null], i) => ({ key, code: codes[i] ?? '""' })),
    );
  }
  const pick = pickOf(keys, ctx);
  // `one`/`other` is the commonest select, and a ternary a fraction of a switch's size.
  if (codes.length === 2) {
    const [first, second] = codes as [string, string];
    return `${pick} ? ${second} : ${first}`;
  }
  const cases = codes.map((code, i) => `case ${i}: return ${code};`);
  return `{ switch (${pick}) { ${cases.join(' ')} } }`;
}

/** A pattern's part, or code already compiled. */
export type Piece = Model.Pattern[number] | { readonly type: 'code'; readonly code: string };

// Neither `p`, `t`, nor `v`: they name params, text messages and hoisted constants.
const LOCALS = 'abcdefghijklmnoqrsuwxyz';

/**
 * A select's body. Selectors whose text is apart join their texts, one after another, instead of
 * a case per combination of keys, which multiplies to megabytes.
 */
export function selectCode(
  msg: Model.SelectMessage,
  {
    codes,
    compile,
    ...ctx
  }: Context & {
    readonly codes: ReadonlyArray<string>;
    readonly compile: (pattern: ReadonlyArray<Piece>) => Array<string>;
  },
): string {
  const segments = factor(
    msg,
    ctx.selectors.map((s) => s.numeric),
  );
  if (!segments) {
    const keys = msg.variants.map((v) => v.keys.map((k) => (k.type === '*' ? null : k.value)));
    return joint(keys, codes, ctx);
  }
  // `$.rich` joins text as `+` does, so a variant without markup reads the same through it.
  const rich = hasMarkup(msg);
  const locals: Array<string> = [];
  const local = (): string => {
    const name = LOCALS[locals.length] ?? `s${locals.length}`;
    locals.push(name);
    return name;
  };
  const joined = segments.flatMap(({ at, variants }): Array<Piece> => {
    const selectors = at.map((j) => ctx.selectors[j] as Selector);
    const [only] = selectors;
    if (!only) {
      return (variants[0] as { value: Model.Pattern }).value;
    }
    const texts = variants.map((v) => {
      const items = compile(v.value);
      return rich ? `[${items.join(', ')}]` : items.join(' + ') || '""';
    });
    let code: string;
    if (selectors.length === 1) {
      const cases = variants.map((v, i) => ({
        key: v.keys[0] as string | null,
        code: texts[i] as string,
      }));
      code = choice(only, cases, local);
    } else {
      const name = local();
      const pick = pickOf(
        variants.map((v) => v.keys),
        { selectors, scope: ctx.scope },
      );
      const tests = texts
        .slice(0, -1)
        .map((text, i) => `${i === 0 ? `(${name} = ${pick})` : name} === ${i} ? ${text} : `);
      code = `${tests.join('')}${texts.at(-1) as string}`;
    }
    return [{ type: 'code', code: `${rich ? '...' : ''}(${code})` }];
  });
  const items = compile(joined);
  let body = items.join(' + ') || '""';
  if (rich) {
    body = `$.rich([${items.join(', ')}])`;
  }
  return locals.length > 0 ? `{ let ${locals.join(', ')}; return ${body}; }` : body;
}
