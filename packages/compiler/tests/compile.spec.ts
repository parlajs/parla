import { icu } from '@parlajs/format-icu';
import { mf2 } from '@parlajs/format-mf2';
import type { Model } from 'messageformat';
import { describe, expect, it } from 'vitest';

import { createRuntime } from '../../core/src/runtime.ts';
import { compileMessage } from '../src/compile/compile.ts';
import type { CustomFunctions, MessageInfo } from '../src/compile/info.ts';
import { ModuleScope } from '../src/compile/scope.ts';
import { signature } from '../src/types/signature.ts';

const adapters = { icu, mf2 };

type Message = (p: object, rt: unknown) => unknown;

function compile(
  format: keyof typeof adapters,
  source: string,
  custom: CustomFunctions = {},
): { fn: Message; info: MessageInfo; sig: string } {
  const scope = new ModuleScope();
  const { body, info } = compileMessage(adapters[format].parse(source), { scope, custom });
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval -- evaluates the generated chunk code
  const factory = new Function(
    `${scope.consts.join('\n')}\nreturn (p, $) => ${body};`,
  ) as () => Message;
  return { fn: factory(), info, sig: signature(info) };
}

const link = (children: unknown): object => ({ link: children });

function run(
  format: keyof typeof adapters,
  source: string,
  params: object = {},
  locale = 'en',
): unknown {
  return compile(format, source).fn(params, createRuntime(locale));
}

const body = (source: string): string => compileMessage(icu.parse(source)).body;

/** A select on `$x :number`, which a custom format may build without MF2's checks. */
const selectOf = (keys: Array<string>): Model.SelectMessage => ({
  type: 'select',
  declarations: [
    {
      type: 'input',
      name: 'x',
      value: {
        type: 'expression',
        arg: { type: 'variable', name: 'x' },
        functionRef: { type: 'function', name: 'number' },
      },
    },
  ],
  selectors: [{ type: 'variable', name: 'x' }],
  variants: keys.map((value, i) => ({
    keys: [value === '*' ? { type: '*' } : { type: 'literal', value }],
    value: [`${value}${i}`],
  })),
});

const pick = (keys: Array<string>, x: number): unknown => {
  const { body: code } = compileMessage(selectOf(keys));
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval -- evaluates the generated chunk code
  const fn = new Function('p', '$', code.startsWith('{') ? code : `return ${code}`) as Message;
  return fn({ x }, createRuntime('en'));
};

describe('ICU', () => {
  it('interpolates', () => {
    expect(run('icu', 'Hello {name}!', { name: 'Ada' })).toBe('Hello Ada!');
    expect(run('icu', 'Hi {n}', { n: 12_345 })).toBe('Hi 12,345');
  });

  it('selects plural forms, exact matches first', () => {
    const src = '{count, plural, =0 {No items} one {# item} other {# items}}';
    expect(run('icu', src, { count: 0 })).toBe('No items');
    expect(run('icu', src, { count: 1 })).toBe('1 item');
    expect(run('icu', src, { count: 1200 })).toBe('1,200 items');
    expect(
      run('icu', '{count, plural, one {# articolo} other {# articoli}}', { count: 1 }, 'it'),
    ).toBe('1 articolo');
    expect(
      run('icu', '{count, plural, one {# articolo} other {# articoli}}', { count: 3 }, 'it'),
    ).toBe('3 articoli');
  });

  it('selects by one selector without pick, the first of equal keys', () => {
    const rt = createRuntime('ar');
    const plural = '{n, plural, =0 {none} =2 {pair} one {single} few {some} other {many}}';
    expect(body(plural)).not.toContain('pick');
    expect([0, 1, 2, 3, 11].map((n) => compile('icu', plural).fn({ n }, rt))).toStrictEqual([
      'none',
      'single',
      'pair',
      'some',
      'many',
    ]);
    // An exact key and a category: a ternary, the exact key first wherever it is written.
    const late = '{n, plural, one {single} =1 {exact} other {many}}';
    expect(body(late)).not.toContain('switch');
    expect([1, 5].map((n) => run('icu', late, { n }))).toStrictEqual(['exact', 'many']);
    const strings = '{g, select, 1 {one} male {He} other {They}}';
    // Text, so `1.0` is not `1`.
    expect(['1', '1.0', 'male'].map((g) => run('icu', strings, { g }))).toStrictEqual([
      'one',
      'They',
      'He',
    ]);
    expect(pick(['*', 'one', 'one', '1', '01', '*'], 1)).toBe('13');
    expect(pick(['*', 'one', 'one', '*'], 1)).toBe('one1');
    expect(pick(['*', 'one', '*'], 2)).toBe('*0');
    expect(pick(['one', '3'], 7)).toBe('31');
  });

  it('joins the texts of independent selectors, not a case per combination', () => {
    const thirteen = Array.from({ length: 13 }, (_, i) => i);
    const selects = thirteen.map((i) => `{a${i}, select, k {x${i}} other {o${i}}} `).join('');
    const code = body(selects);
    // 8,192 variants made 1.5 MB.
    expect(code.length).toBeLessThan(1000);
    expect(code).not.toMatch(/pick|switch/u);
    const params = Object.fromEntries(thirteen.map((i) => [`a${i}`, i % 3 === 0 ? 'k' : 'z']));
    expect(run('icu', selects, params)).toBe(
      thirteen.map((i) => `${i % 3 === 0 ? 'x' : 'o'}${i} `).join(''),
    );
    const plurals =
      '{n, plural, =0 {no file} one {# file} other {# files}} in {m, plural, one {# folder} other {# folders}}';
    expect(body(plurals)).not.toContain('pick');
    expect(
      [
        [0, 1],
        [1, 2],
        [5, 1],
      ].map(([n, m]) => run('icu', plurals, { n, m })),
    ).toStrictEqual(['no file in 1 folder', '1 file in 2 folders', '5 files in 1 folder']);
  });

  it('picks a case per combination where a text reads both keys', () => {
    const src =
      '{a, select, x {{b, select, y {1} other {2}}} other {{b, select, y {3} other {4}}}}';
    expect(body(src)).toContain('pick');
    expect(
      [
        ['x', 'y'],
        ['x', 'z'],
        ['z', 'y'],
        ['z', 'z'],
      ].map(([a, b]) => run('icu', src, { a, b })),
    ).toStrictEqual(['1', '2', '3', '4']);
  });

  it('supports offset plurals', () => {
    const src =
      '{n, plural, offset:1 =0 {nobody} =1 {only you} one {you and # other} other {you and # others}}';
    expect(run('icu', src, { n: 0 })).toBe('nobody');
    expect(run('icu', src, { n: 1 })).toBe('only you');
    expect(run('icu', src, { n: 2 })).toBe('you and 1 other');
    expect(run('icu', src, { n: 5 })).toBe('you and 4 others');
  });

  it('selects ordinals and strings', () => {
    const ord = '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}';
    expect([1, 2, 3, 4, 11, 22].map((n) => run('icu', ord, { n }))).toStrictEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '22nd',
    ]);
    const sel = '{g, select, female {She} male {He} other {They}} replied';
    expect(run('icu', sel, { g: 'female' })).toBe('She replied');
    expect(run('icu', sel, { g: 'x' })).toBe('They replied');
  });

  it('formats numbers and dates with Intl', () => {
    expect(run('icu', '{a, number, ::currency/EUR}', { a: 9.5 })).toBe('€9.50');
    expect(run('icu', '{a, number, ::currency/EUR}', { a: 9.5 }, 'it')).toBe('9,50 €');
    expect(run('icu', '{p, number, percent}', { p: 0.25 })).toBe('25%');
    const d = new Date(Date.UTC(2026, 0, 15, 12));
    expect(run('icu', '{d, date, short}', { d }, 'en')).toBe(
      new Intl.DateTimeFormat('en', { dateStyle: 'short' }).format(d),
    );
  });

  it('turns tags into markup callbacks', () => {
    expect(
      run('icu', 'Accept the <link>terms of {site}</link>.', { site: 'Parla', link }),
    ).toStrictEqual(['Accept the ', { link: 'terms of Parla' }, '.']);
    // All-text results collapse to a string.
    expect(run('icu', 'Accept the <link>terms</link>.', { link: (c: string) => `[${c}]` })).toBe(
      'Accept the [terms].',
    );
  });

  it('infers parameter types', () => {
    expect(compile('icu', '{count, plural, one {# item} other {# items}}').sig).toBe(
      '(params: { count: number | bigint }): string',
    );
    expect(compile('icu', '{g, select, a {A} b {B} other {C}}').sig).toBe(
      '<G extends string>(params: { g: "a" | "b" | "other" | Other<G> }): string',
    );
    expect(compile('icu', 'On {d, date, short}').sig).toBe(
      '(params: { d: Date | number }): string',
    );
    expect(compile('icu', 'Hi {name}').sig).toBe('(params: { name: string | number }): string');
    expect(compile('icu', 'Plain').sig).toBe(': Text');
    expect(compile('icu', 'See <b>this</b>').sig).toBe('(params: { b: Markup<Node> }): Node');
  });

  it('reports syntax errors', () => {
    expect(() => icu.parse('{count, plural, one {x}')).toThrow(/ICU/);
  });

  it("keeps a '<' quote as text, braces inside included", () => {
    expect(run('icu', "Pick an '<option>' for {name}", { name: 'Ada' })).toBe(
      'Pick an <option> for Ada',
    );
    expect(run('icu', "'<b>{x}</b>' and <b>{x}</b>", { x: 1, b: link })).toStrictEqual([
      '<b>{x}</b> and ',
      { link: '1' },
    ]);
    expect(compile('icu', "'<head>' only").sig).toBe(': Text');
    // `''` is an escaped apostrophe: the tag after it stays markup
    expect(run('icu', "Say ''<b>hi</b>''", { b: link })).toStrictEqual([
      "Say '",
      { link: 'hi' },
      "'",
    ]);
  });

  it('compiles custom functions declared in the config, typed by their kind', () => {
    const custom = { capitalize: 'string', ago: 'date' } as const;
    expect(compile('icu', 'By {name, capitalize}', custom).sig).toBe(
      '(params: { name: string }): string',
    );
    expect(compile('icu', '{d, ago}', custom).sig).toBe('(params: { d: Date | number }): string');
    expect(() => compile('icu', 'By {name, capitalize}')).toThrow(/unknown function :capitalize/);
  });

  it('hands a custom function its options as written, and Intl its numbers', () => {
    const seen: Array<unknown> = [];
    const functions = {
      mask: ({ options }: { options: unknown }): string => String(seen.push(options)),
    };
    const { fn } = compile('mf2', '{$x :mask zip=|01234| id=12345678901234567890 on=true}', {
      mask: 'string',
    });
    fn({ x: 1 }, createRuntime('en', { functions }));
    expect(seen).toStrictEqual([{ zip: '01234', id: '12345678901234567890', on: 'true' }]);
    expect(run('mf2', '{$n :number minimumFractionDigits=02}', { n: 1 })).toBe('1.00');
  });
});

describe(signature, () => {
  it('quotes a param that is no identifier, and types a select without keys as a string', () => {
    expect(compile('mf2', '{$my-name}').sig).toBe(
      '(params: { "my-name": string | number }): string',
    );
    expect(
      compile('mf2', '.input {$x :string}\n.input {$y :string}\n.match $x $y\n* * {{a}}').sig,
    ).toBe('(params: { x: (string & {}); y: (string & {}) }): string');
  });

  it('makes default markup optional, and the params too when nothing else is needed', () => {
    const { info } = compile('icu', 'See <b>this</b>');
    expect(signature(info, new Set(['b']))).toBe('(params?: { b?: Markup<Node> }): Node');
    const { info: named } = compile('icu', 'See <b>{name}</b>');
    expect(signature(named, new Set(['b']))).toBe(
      '(params: { name: string | number; b?: Markup<Node> }): Node',
    );
  });

  it("types a select's params per branch, and once when every branch needs the same", () => {
    expect(
      compile('icu', '{context, select, part_one {Part one} other {Part {part} / {title}}}').sig,
    ).toBe(
      '<G extends string>(params: { context: "part_one" } | { context: "other" | Other<G>; part: string | number; title: string | number }): string',
    );
    expect(compile('icu', '{g, select, a {A {n}} other {B {n}}}').sig).toBe(
      '<G extends string>(params: { g: "a" | "other" | Other<G>; n: string | number }): string',
    );
    // A nested plural is a second selector: the outer key still decides alone. A plain string needs every param.
    expect(
      compile(
        'icu',
        '{g, select, male {{n, plural, one {# {x}} other {#}}} other {{n, number} {y}}}',
      ).sig,
    ).toBe(
      '<G extends string>(params: { g: "male"; n: number | bigint; x: string | number } | { g: "other"; n: number | bigint; y: string | number } | { g: Other<G>; n: number | bigint; x: string | number; y: string | number }): string',
    );
    // MF2's `other` is a key like any.
    expect(compile('mf2', '.input {$g :string}\n.match $g\nother {{{$x}}}\n* {{{$y}}}').sig).toBe(
      '<G extends string>(params: { g: "other"; x: string | number } | { g: "other" | Other<G>; x: string | number; y: string | number }): string',
    );
    // Not first, so `a` may fall through to `*` for some `n`.
    const later =
      '.input {$n :number}\n.input {$g :string}\n.match $n $g\none a {{{$x}}}\n* * {{{$y}}}';
    expect(compile('mf2', later).sig).toBe(
      '<G extends string>(params: { g: "a"; n: number | bigint; x: string | number; y: string | number } | { g: "other"; n: number | bigint; y: string | number } | { g: Other<G>; n: number | bigint; x: string | number; y: string | number }): string',
    );
    // Where each `*` of the select has a twin with `a`, `a` decides alone after a plural or in one.
    for (const source of [
      '{n, plural, one {1} other {#}} {g, select, a {{x}} other {{y}}}',
      '{n, plural, one {{g, select, a {{x}} other {{y}}}} other {{g, select, a {{x}} other {#}}}}',
    ]) {
      expect(compile('icu', source).sig).toContain(
        '{ g: "a"; n: number | bigint; x: string | number } |',
      );
    }
  });

  it.each([
    // `* a` hides `* *`; `0 *` reads nothing.
    ['n $g', '0 * {{none}}\n* a {{A {$x1}}}\n* * {{{$x0}}}', 'x1'],
    // `a *` hides `* one` and `* *`.
    ['g $n', 'a * {{A {$x}}}\n* one {{B {$y}}}\n* * {{C}}', 'x'],
    // `one a 2` hides `one * 2`, and `* a *` hides `* * *`.
    ['n $g $m', 'one a 2 {{A {$x}}}\n* a * {{B}}\none * 2 {{C {$y}}}\n* * * {{D}}', 'x'],
    // `one *` ranks above `* a`: the first selector decides first.
    ['n $g', 'one * {{C {$y}}}\n* a {{A}}\n* * {{D}}', 'y'],
    // `a one` hides `* one`, but not `* *`.
    ['g $n', 'a one {{A {$x}}}\n* one {{B {$y}}}\n* * {{C {$z}}}', 'x z'],
  ])('needs for a key only the `*` variants no twin hides: .match $%s', (match, variants, own) => {
    const selectors = match.split(' $');
    const inputs = selectors.map((s) => `.input {$${s} :${s === 'g' ? 'string' : 'number'}}`);
    const { info } = compile('mf2', `${inputs.join('\n')}\n.match $${match}\n${variants}`);
    expect([...(info.branches?.needs.get('a') ?? info.params.keys())].toSorted()).toStrictEqual(
      [...selectors, ...own.split(' ')].toSorted(),
    );
  });

  it("finds a lone select's branches in time linear in its keys", () => {
    const keys = Array.from({ length: 9999 }, (_, k) => `k${k} {{x${k % 3}}} `).join('');
    const model = icu.parse(`{g, select, ${keys}other {b}}`);
    const start = performance.now();
    const { info } = compileMessage(model, { scope: new ModuleScope() });
    expect(info.branches?.needs.size).toBe(10_000);
    // Each key read every variant: this took 2 s.
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('MF2', () => {
  it('matches plurals with .input and .match', () => {
    const src =
      '.input {$count :number}\n.match $count\n0 {{No items}}\none {{{$count} item}}\n* {{{$count} items}}';
    expect(run('mf2', src, { count: 0 })).toBe('No items');
    expect(run('mf2', src, { count: 1 })).toBe('1 item');
    expect(run('mf2', src, { count: 7 })).toBe('7 items');
    expect(compile('mf2', src).sig).toBe('(params: { count: number | bigint }): string');
  });

  it('matches on several selectors', () => {
    const src =
      '.input {$n :integer}\n.input {$g :string}\n.match $n $g\none female {{She has one}}\none * {{One}}\n* female {{She has {$n}}}\n* * {{{$n}}}';
    expect(run('mf2', src, { n: 1, g: 'female' })).toBe('She has one');
    expect(run('mf2', src, { n: 1, g: 'x' })).toBe('One');
    expect(run('mf2', src, { n: 4, g: 'female' })).toBe('She has 4');
    expect(run('mf2', src, { n: 4, g: 'x' })).toBe('4');
  });

  it('joins the texts of independent selectors, cutting text anywhere', () => {
    const src = `.input {$n :number}
.input {$m :number}
.match $n $m
one one {{{$n} day and {$m} hour}}
one * {{{$n} day and {$m} hours}}
* one {{{$n} days and {$m} hour}}
* * {{{$n} days and {$m} hours}}`;
    expect(compileMessage(mf2.parse(src)).body).not.toContain('pick');
    expect(run('mf2', src, { n: 1, m: 2 })).toBe('1 day and 2 hours');
    expect(run('mf2', src, { n: 3, m: 1 })).toBe('3 days and 1 hour');
  });

  it('keeps the variant listed first where exact keys tie', () => {
    // `1.0` and `1` both match 1: which comes first depends on $g's key.
    const src = `.input {$n :number}
.input {$g :string}
.match $n $g
1.0 * {{X-}}
1 * {{Y-}}
1 a {{Ya}}
1.0 a {{Xa}}
* a {{Oa}}
* * {{O-}}`;
    expect(['a', 'b'].map((g) => run('mf2', src, { n: 1, g }))).toStrictEqual(['Ya', 'X-']);
    // One number written two ways, each combination once.
    const twice =
      '.input {$n :number}\n.input {$g :string}\n.match $n $g\n1.0 a {{Xa}}\n1 * {{Y-}}\n* a {{Oa}}\n* * {{O-}}';
    expect(['a', 'b'].map((g) => run('mf2', twice, { n: 1, g }))).toStrictEqual(['Xa', 'Y-']);
  });

  it("joins rich text into the variant's parts, unless markup would cross runs", () => {
    const rt = createRuntime('en');
    const parts = `.input {$n :number}
.input {$m :number}
.match $n $m
one one {{{#b}{$n} {#i}file{/i}{/b} in {$m} folder}}
one * {{{#b}{$n} {#i}file{/i}{/b} in {$m} folders}}
* one {{{#b}{$n} files{/b} in {$m} folder}}
* * {{{#b}{$n} files{/b} in {$m} folders}}`;
    const joined = compile('mf2', parts);
    expect(compileMessage(mf2.parse(parts)).body).not.toContain('pick');
    expect(joined.fn({ n: 2, m: 1, b: link }, rt)).toStrictEqual([
      { link: '2 files' },
      ' in ',
      '1',
      ' folder',
    ]);
    expect(joined.fn({ n: 1, m: 2, b: link, i: link }, rt)).toStrictEqual([
      { link: ['1', ' ', { link: 'file' }] },
      ' in ',
      '2',
      ' folders',
    ]);
    // `{#i}` opens before $n's text where n is 1 and after it otherwise.
    const crossing = `.input {$n :number}
.input {$g :string}
.match $n $g
one a {{{#i}x{$m}k1{/i}}}
one * {{{#i}x{$m}k2{/i}}}
* a {{y{#i}{$m}k1{/i}}}
* * {{y{#i}{$m}k2{/i}}}`;
    expect(compileMessage(mf2.parse(crossing)).body).toContain('pick');
    expect(compile('mf2', crossing).fn({ n: 2, g: 'a', m: 3, i: link }, rt)).toStrictEqual([
      'y',
      { link: '3k1' },
    ]);
    // Where n is not one, $n's run closes the `{#i}` before it.
    const closing = crossing.replaceAll('{{y{#i}', '{{{#i}y{/i}{#i}z');
    expect(compileMessage(mf2.parse(closing)).body).toContain('pick');
    expect(compile('mf2', closing).fn({ n: 2, g: 'b', m: 3, i: link }, rt)).toStrictEqual([
      { link: 'y' },
      { link: 'z3k2' },
    ]);
  });

  it('drops a selector its text never depends on', () => {
    const same =
      '.input {$n :number}\n.input {$g :string}\n.match $n $g\none a {{x}}\none * {{x}}\n* a {{x}}\n* * {{x}}';
    expect(compileMessage(mf2.parse(same)).body).toBe('"x"');
    expect(compileMessage(mf2.parse(same.replaceAll('{{x}}', '{{}}'))).body).toBe('""');
    const one =
      '.input {$n :number}\n.input {$g :string}\n.match $n $g\none a {{1}}\none * {{1}}\n* a {{2}}\n* * {{2}}';
    expect(compileMessage(mf2.parse(one)).body).toBe('($.c(p["n"]) === "one" ? "1" : "2")');
  });

  it('formats with functions and local declarations', () => {
    expect(run('mf2', 'Total {$a :currency currency=EUR}', { a: 3 })).toBe('Total €3.00');
    expect(
      run('mf2', '.local $x = {$v :number minimumFractionDigits=2}\n{{Value {$x}}}', { v: 2 }),
    ).toBe('Value 2.00');
    expect(run('mf2', '{$n :integer}', { n: 2.7 })).toBe('3');
  });

  it('types the params options read', () => {
    expect(compile('mf2', '{$n :currency currency=$c}').sig).toBe(
      compile('mf2', '{$n :number} {$c}').sig,
    );
    const local = '.local $d = {$digits :number}\n{{{$n :number minimumFractionDigits=$d}}}';
    expect(compile('mf2', local).info.params.has('digits')).toBe(true);
    const branch = '.input {$k :string}\n.match $k\na {{{$n :currency currency=$c}}}\n* {{x}}';
    expect(compile('mf2', branch).sig).toContain(
      '{ c: string | number; k: "a"; n: number | bigint }',
    );
  });

  it('writes numeric options a module can parse', () => {
    const scope = new ModuleScope();
    compileMessage(mf2.parse('{$n :number minimumIntegerDigits=02}'), { scope });
    expect(scope.consts).toStrictEqual(['const v0 = { "minimumIntegerDigits": 2 };']);
    expect(run('mf2', '{$n :number minimumIntegerDigits=02}', { n: 3 })).toBe('03');
  });

  it('renders markup', () => {
    const out = run('mf2', 'Read the {#link}guide{/link}{#br/}now', {
      link: (c: unknown) => ({ a: c }),
      br: () => ({ br: true }),
    });
    expect(out).toStrictEqual(['Read the ', { a: 'guide' }, { br: true }, 'now']);
  });

  it('renders markup inside markup', () => {
    const params = {
      name: 'Ann',
      b: (c: unknown): object => ({ b: c }),
      link,
      i: (c: unknown): object => ({ i: c }),
    };
    const tree = ['Hi ', { b: ['bold ', { link: 'here' }, ' and ', { i: 'Ann' }] }, '!'];
    expect(
      run('mf2', 'Hi {#b}bold {#link}here{/link} and {#i}{$name}{/i}{/b}!', params),
    ).toStrictEqual(tree);
    expect(run('mf2', '{#b}{#i}{#link}deep{/link}{/i}{/b}', params)).toStrictEqual([
      { b: [{ i: [{ link: 'deep' }] }] },
    ]);
    const br = { b: params.b, br: (): object => ({ br: true }) };
    const inside = [{ b: ['a', { br: true }, 'c'] }];
    expect(run('mf2', '{#b}a{#br/}c{/b}', br)).toStrictEqual(inside);
    expect(run('icu', '<b>a<br/>c</b>', br)).toStrictEqual(inside);
  });

  it('reads no callback every object inherits', () => {
    const source = '{#toString}guide{/toString}{#valueOf/}';
    expect(run('mf2', source)).toBe('guide');
    expect(run('mf2', source, { toString: link, valueOf: () => '!' })).toStrictEqual([
      { link: 'guide' },
      '!',
    ]);
  });

  it('takes literal operands and options, or none', () => {
    expect(run('mf2', '{$n :number useGrouping=false}', { n: 12_345 })).toBe('12345');
    expect(run('mf2', '{|hello| :string}')).toBe('hello');
    expect(compile('mf2', '{:number}').info.params.size).toBe(0);
  });

  it('rejects selectors that cannot select', () => {
    expect(() => compile('mf2', '.input {$d :datetime}\n.match $d\na {{A}}\n* {{B}}')).toThrow(
      ':datetime cannot be used as a selector',
    );
    // MF2 rejects it when parsing; a custom format may not
    const model: Model.SelectMessage = {
      type: 'select',
      declarations: [],
      selectors: [{ type: 'variable', name: 'x' }],
      variants: [{ keys: [{ type: '*' }], value: ['B'] }],
    };
    expect(() => compileMessage(model)).toThrow(
      'selector $x needs an annotation such as :number or :string',
    );
  });

  it('rejects unknown functions and bad markup', () => {
    expect(() => compile('mf2', '{#b}x{/i}')).toThrow('closing markup {/i} has no matching open');
    expect(() => compile('mf2', '{$x :sparkle}')).toThrow(/unknown function :sparkle/);
    expect(() => compile('mf2', '{#b}never closed')).toThrow(/never closed/);
    expect(() => compile('mf2', '{#b}{#i}x{/b}{/i}')).toThrow(
      'closing markup {/b} has no matching open',
    );
    // i18next keeps tags and values apart, so a converted catalog may reuse a name.
    expect(() => compile('icu', '<score>{score}</score>/100')).toThrow(
      '"score" names both markup and a param: rename one',
    );
    expect(() => compile('mf2', '{#b}{$b :number}{/b}')).toThrow(
      '"b" names both markup and a param',
    );
    expect(() => compile('mf2', '{#link href=$url}terms{/link}')).toThrow(
      'markup {#link} takes no options: pass href as a param',
    );
    expect(() => mf2.parse('{{unclosed')).toThrow('MF2 "}}" is missing');
    expect(() => mf2.parse('.input {$x :number}\n.match $x\none {{a}}')).toThrow(
      'MF2 .match needs a variant',
    );
  });

  it.each([
    ['icu', 'Hi {__proto__}'],
    ['icu', '{__proto__, plural, other {#}}'],
    ['mf2', 'Hi {$__proto__}'],
    ['mf2', '{#__proto__}x{/__proto__}'],
    ['mf2', '{#__proto__ /}'],
    ['mf2', '{$n :number __proto__=$x}'],
  ] as const)('rejects a name no call can pass, in %s: %s', (format, source) => {
    expect(() => compile(format, source)).toThrow('cannot be named "__proto__"');
  });

  it('lets a local variable be named "__proto__"', () => {
    expect(
      compile('mf2', '.local $__proto__ = {|z|}\n{{{$__proto__}}}').fn({}, createRuntime('en')),
    ).toBe('z');
  });
});
