import { icu } from '@parlajs/format-icu';
import { mf2 } from '@parlajs/format-mf2';
import { IntlMessageFormat } from 'intl-messageformat';
import { MessageFormat } from 'messageformat';
import { DraftFunctions } from 'messageformat/functions';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { createRuntime } from '../../core/src/runtime.ts';
import { compileMessage } from '../src/compile/compile.ts';
import { ModuleScope } from '../src/compile/scope.ts';

const run = (
  { parse }: typeof icu,
  { source, params, locale = 'en' }: { source: string; params: object; locale?: string },
): unknown => {
  const scope = new ModuleScope();
  const { body } = compileMessage(parse(source), { scope });
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval -- evaluates the generated chunk code
  const fn = new Function(
    'p',
    '$',
    `${scope.consts.join('\n')}\n${body.startsWith('{') ? body : `return ${body}`}`,
  ) as (p: object, rt: unknown) => unknown;
  return fn(params, createRuntime(locale, { timeZone: 'UTC' }));
};

const d = new Date(Date.UTC(2026, 10, 29, 13, 5, 9));

const formatJs = (source: string, params: Record<string, unknown>, locale = 'en'): unknown =>
  new IntlMessageFormat(source, locale).format(params);

const messageFormat = (source: string, params: Record<string, unknown>, locale = 'en'): unknown =>
  new MessageFormat(locale, source, {
    bidiIsolation: 'none',
    functions: DraftFunctions,
  }).format(params, (error) => {
    throw error;
  });

/** The references format in the machine's zone. */
function inUtc(): void {
  vi.stubEnv('TZ', 'UTC');
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
}

const dated = (source: string): unknown => run(mf2, { source, params: { d } });

// FormatJS hands a callback its chunks as an array; brackets the source cannot hold show a parsed tag.
const wrap =
  (tag: string) =>
  (chunks: unknown): string =>
    `[${tag}:${Array.isArray(chunks) ? chunks.join('') : String(chunks)}]`;

const times = (count: number, part: (n: number) => string): string =>
  Array.from({ length: count }, (_, n) => part(n)).join('');

/** `depth` levels, the first outermost, each holding the next. */
function nest(depth: number, level: (n: number, inner: string) => string): string {
  let source = 'x';
  for (let n = depth - 1; n >= 0; n -= 1) {
    source = level(n, source);
  }
  return source;
}

describe('ICU, against intl-messageformat', () => {
  it.each([
    '{d, date, medium}',
    '{d, date, long}',
    '{d, date, full}',
    '{d, date, ::MMMM}',
    '{d, date, ::yyyyMMdd}',
    '{d, date, ::yMMMd}',
    '{d, date, ::EEEEdMMMMy}',
    '{d, date, ::EEE, MMM d}',
    '{d, date, ::yyMMMMM}',
    '{d, date, ::hhmm}',
    '{d, time}',
    '{d, time, short}',
    '{d, time, medium}',
    '{d, time, long}',
    '{d, time, ::Hms}',
    '{d, time, ::HHmm}',
    '{d, time, ::hmma}',
    '{d, time, ::hmz}',
    '{d, time, ::yMMMdHmzzzz}',
  ])('formats %s', (source) => {
    inUtc();
    for (const locale of ['en', 'en-GB']) {
      expect(run(icu, { source, params: { d }, locale })).toBe(formatJs(source, { d }, locale));
    }
  });

  it.each([
    '{n, number}',
    '{n, number, integer}',
    '{n, number, percent}',
    '{n, number, ::percent}',
    '{n, number, ::percent .00}',
    '{n, number, ::group-off}',
    '{n, number, ::,_}',
    '{n, number, ::scale/100}',
    '{n, number, ::scale/0.01 .00}',
    '{n, number, ::currency/EUR}',
    '{n, number, ::currency/JPY}',
    '{n, number, ::currency/EUR unit-width-full-name}',
    '{n, number, ::currency/CAD unit-width-narrow}',
    '{n, number, ::currency/EUR sign-accounting}',
    '{n, number, ::unit/kilometer}',
    '{n, number, ::unit/mile-per-hour unit-width-full-name}',
    '{n, number, ::measure-unit/length-meter}',
    '{n, number, ::compact-short}',
    '{n, number, ::compact-long}',
    '{n, number, ::K currency/USD}',
    '{n, number, ::scientific}',
    '{n, number, ::engineering}',
    '{n, number, ::.00}',
    '{n, number, ::.0#}',
    '{n, number, ::.##}',
    '{n, number, ::.00*}',
    '{n, number, ::@@@}',
    '{n, number, ::@##}',
    '{n, number, ::precision-integer}',
    '{n, number, ::precision-integer rounding-mode-floor}',
    '{n, number, ::sign-always}',
    '{n, number, ::+?}',
    '{n, number, ::sign-never}',
    '{n, number, ::integer-width/*000}',
  ])('formats %s', (source) => {
    for (const n of [0, 1, 0.256, 1234.5, -1_234_567.891]) {
      expect(run(icu, { source, params: { n } })).toBe(formatJs(source, { n }));
    }
  });

  it.each([
    '{n, plural, offset:1 =0 {none} =1 {{n}} one {{n} and # more} other {{n} and # more}}',
    '{ n } of {n, plural, offset:1 =0 {none} other {# more}}',
    '{n, plural, one {{n, number, ::.0} item} other {{n, number, ::.0} items}}',
    '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}',
    '{n, plural, other {{g, select, a {# in select} other {#}}}}',
    "{n, plural, other {{g, select, other {{g} '#' it''s '{x}' {m, plural, other {#}}}}}}",
    '{n, plural, other {{g, select, other {{n, number, ::.0#} #}}}}',
    '{n, plural, one {{n, number, ::.0#}} other {{n, number, ::.##} #}}',
    "{n, plural, offset:1 other {{n, number} {n, number, ::.0} it's '#' '{'}}",
  ])('selects by %s', (source) => {
    for (const n of [0, 1, 2, 3, 11, 21]) {
      const params = { n, g: 'a', m: 7 };
      expect(run(icu, { source, params })).toBe(formatJs(source, params));
    }
  });

  it.each([
    '{g, select, other {it}}{g, select, a {A} other {B}}',
    '{g, select, other {{g, select, a {A} other {B}}C}}',
    '{n, plural, =0 {none} one {# item} other {# items}} {n, plural, one {is} other {are}}',
    '{n, plural, one {a} other {b}}{n, plural, =1 {X} other {Y}}',
    '{n, selectordinal, one {#st} two {#nd} other {#th}} {n, plural, one {# day} other {# days}}',
    '{n, plural, other {#}} {n, plural, offset:1 other {#}} {n}',
    '{n, selectordinal, one {#st} other {#th}} {n, plural, one {# day} other {# days}}',
    '{g, select, other {{n, plural, one {a} other {b}}{n, plural, =1 {X} other {Y}}}}',
    '{n} {g, select, other {{n, plural, offset:1 other {#}}}}',
    '{n, plural, =0 {none} other {{g, select, a {{n, plural, one {# item} other {# items}}} other {-}}}}',
    '{n, plural, one {A} other {{n, plural, =1 {X} other {Y}}}}',
    '{n, plural, =0 {-} other {{n, plural, offset:1 other {{n, plural, one {#} other {# x}}}}}}',
    '{n, plural, offset:1 =0 {-} other {{n, selectordinal, other {{n, plural, offset:1 one {#} other {# x}}}}}}',
    '{n, plural, =0 {z} other {{g, select, other {{n, plural, one {A} other {B}}}}{n, plural, =5 {F} other {G}}}}',
    '{n, plural, =0 {a} other {b}}{n, plural, =1 {c} other {d}}',
    '{n, plural, =0 {a} one {b} other {c}} {n, plural, =0 {d} few {e} other {f}}',
    '{n, plural, =1 {A} other {{n, selectordinal, one {#st} two {#nd} other {#th}}}}',
    '{n, plural, =0 {A} other {{n, plural, offset:1 one {# item} other {# items}}}}',
    '{n, plural, one {{n, plural, =1 {A} other {B}}} other {C}}',
    '{n, plural, one {a} other {b}}{n, plural, =1 {c} other {d}}{n, plural, =2 {e} other {f}}',
    '{n, plural, one {a} other {{n, plural, =2 {b} other {{n, plural, one {c} other {{n, plural, =21 {d} other {e}}}}}}}}',
  ])('keeps the text of each selector on one argument: %s', (source) => {
    for (const [n, g] of [
      [0, 'a'],
      [1, 'z'],
      [2, 'a'],
      [21, 'z'],
    ]) {
      expect(run(icu, { source, params: { n, g } })).toBe(formatJs(source, { n, g }));
    }
  });

  it('reads plurals of one argument in each other as one, in a variant per key', () => {
    const source = `${times(14, (n) => `{n, plural, =${n} {is ${n}} other {`)}many${times(14, () => '}}')}`;
    const model = icu.parse(source);
    expect(model).toMatchObject({ variants: { length: 15 } });
    expect(compileMessage(model, { scope: new ModuleScope() }).body.length).toBeLessThan(500);
    for (const n of [0, 1, 13, 14]) {
      expect(run(icu, { source, params: { n } })).toBe(formatJs(source, { n }));
    }
  });

  it('reads a plural within one of its argument as the key that one took', () => {
    const source = nest(
      10,
      (n, inner) => `{${n % 2 ? 'n' : 'm'}, plural, =${n} {a${n}} other {${inner}#}}`,
    );
    const start = performance.now();
    expect(icu.parse(source)).toMatchObject({ variants: { length: 36 } });
    // Each key copied the plurals within: this took 10 s and 2.5 GB.
    expect(performance.now() - start).toBeLessThan(1000);
    for (const [n, m] of [
      [1, 0],
      [3, 2],
      [5, 8],
      [7, 7],
    ]) {
      expect(run(icu, { source, params: { n, m } })).toBe(formatJs(source, { n, m }));
    }
  });

  it.each([
    [
      2601,
      nest(100, (n, inner) =>
        n % 2
          ? `{n, plural, =${n} {a} other {${inner}}}`
          : `{g, select, k${n} {a} other {${inner}}}`,
      ),
    ],
    [
      10_000,
      nest(36, (n, inner) =>
        n % 4
          ? `{${'ghk'[(n % 4) - 1]}, select, k${n} {a} other {${inner}}}`
          : `{n, plural, =${n} {a} other {${inner}}}`,
      ),
    ],
  ])('converts %i variants of selectors in each other fast', (variants, source) => {
    const start = performance.now();
    expect(icu.parse(source)).toMatchObject({ variants: { length: variants } });
    // Copied for each key, then each copy read in every variant, these took seconds.
    expect(performance.now() - start).toBeLessThan(400);
    for (const [n, g] of [
      [1, 'k0'],
      [3, 'k2'],
      [8, 'k12'],
      [9, 'z'],
    ]) {
      expect(run(icu, { source, params: { n, g, h: g, k: g } })).toBe(
        formatJs(source, { n, g, h: g, k: g }),
      );
    }
  });

  it.each([
    // Each found its case among all keys of its name, in every variant: this took 3 s.
    [
      500,
      'of one argument beside each other',
      times(500, (n) => `{n, plural, =${n} {a} other {b}}`),
      2500,
    ],
    // Each checked every other one of its party: this took 2 s.
    [
      10_000,
      'of one argument and keys',
      times(10_000, () => '{n, plural, one {a} other {b}}'),
      1400,
    ],
    // Each copy sorted its name's keys again: this took 0.9 s.
    [
      10,
      'of two arguments in each other',
      nest(10, (n, inner) => {
        const keys = times(19, (k) => `=${n * 19 + k} {a} `);
        return `{${n % 2 ? 'n' : 'm'}, plural, ${keys}other {${inner}}}`;
      }),
      700,
    ],
  ])('converts %i plurals %s fast', (_, __, source, ms) => {
    const start = performance.now();
    icu.parse(source);
    expect(performance.now() - start).toBeLessThan(ms);
  });

  it.each([
    '{n, plural, =1 {{n, plural, =1 {a} =2 {c} other {{w}}}} other {b}}',
    // The ordinal reads an alias of `n`.
    '{n, plural, one {a} other {b}}{n, selectordinal, one {x} other {y}}',
  ])('needs no param but n: %s', (source) => {
    const { info } = compileMessage(icu.parse(source), { scope: new ModuleScope() });
    expect([...info.params.keys()]).toStrictEqual(['n']);
  });

  it('keeps apart a selector of one argument whose key a member of the party cannot read', () => {
    const source =
      '{n, plural, other {a}}{n, plural, one {b} other {c}}{n, plural, =1 {d} other {e}}';
    for (const [locale, n, text] of [
      ['en', 1, 'abd'],
      ['ru', 21, 'abe'],
      ['en', 5, 'ace'],
    ] as const) {
      expect(run(icu, { source, params: { n }, locale })).toBe(text);
      expect(formatJs(source, { n }, locale)).toBe(text);
    }
  });

  it('joins selects of one argument, which keeps its type per branch', () => {
    const source = '{g, select, other {it}}{g, select, a {A} other {B}}';
    expect(icu.parse(source)).toMatchObject({
      selectors: [{ name: 'g' }],
      variants: { length: 2 },
    });
  });

  it.each([
    "'{a}' {n}",
    "'{'",
    "It''s '{''}' }",
    "'{{' {n}",
    'a } b',
    "l'{n}'o'",
    "'<a#>' {n, plural, other {'<b#>' #}}",
    "'<a{b}''c>' {n}",
    "'<b>' \uE000\uE001 {n} \uE005",
    "\uE000\uE001\uE002\uE003\uE004{n}'{'",
    "'>{n}'",
    "'#'{n}' y",
    "{n, plural, other {'#' '{<b>}'}}",
    "{g, select, other {a'#'{n}'b}}",
    "{n, plural, other {{g, select, other {'#'{n}' '#'}' it''s '#''{n}' z}}}}",
    "{n, plural, other {{g, select, other {No. '#'<b>' it''s {n}'s '#{n}' '#''x}}}}",
  ])('%s quotes as FormatJS does', (source) => {
    const params = { n: 5, g: 'a' };
    expect(run(icu, { source, params })).toBe(formatJs(source, params));
  });

  it.each([
    '{n, plural, one {a}\u200F other {b}}',
    '{n, plural, one {a}\u0085other {b}}',
    '{\u200En\u0085, plural,\u200E offset:\u200E1\u200E one\u0085{a #} =3\u200F{c} other {b #}\u200E}',
    '{n,\u0085number,\u200E::percent}',
    '{n, number, integer\u2028}',
    '{n, number, ::percent\t\u200F }',
    '{n, plural, other {{n, number, ::.0\u0085}}}',
  ])('reads ICU whitespace as FormatJS does: %j', (source) => {
    for (const n of [1, 3, 0.5]) {
      expect(run(icu, { source, params: { n } })).toBe(formatJs(source, { n }));
    }
  });

  it.each([
    'Hi <b>bold <link>here</link> and <i>{name}</i></b>!',
    '<b><i><link>deep</link></i></b>',
    '{n, plural, one {<b>one <i>#</i></b>} other {<b>{n} is <i>#</i></b>}}',
    '<b>{g, select, a {<i>A</i>} other {<link>{name}</link>}}</b>',
  ])('formats markup inside markup: %s', (source) => {
    for (const [n, g] of [
      [1, 'a'],
      [3, 'z'],
    ]) {
      const params = { name: 'Ann', n, g, b: wrap('b'), i: wrap('i'), link: wrap('link') };
      expect(run(icu, { source, params })).toBe(formatJs(source, params));
    }
  });

  it.each([
    'a <{n, plural, one {b} other {c}}> d',
    '<{g, select, other {b}}>x',
    'a<{n, plural, other {b/}}>',
    '<b.c>a</b.c> <bé>{n}</bé>',
    '<b >x</b\u2028> a < b <{n}',
    '<b\u200E>x</b> a <1 b',
    "<b>a'}'b</b>}",
  ])('reads tags as FormatJS does: %s', (source) => {
    for (const n of [1, 2]) {
      const params = { n, g: 'a', b: wrap('b'), 'b.c': wrap('b.c'), bé: wrap('bé') };
      expect(run(icu, { source, params })).toBe(formatJs(source, params));
    }
  });

  it('joins the texts of one variant once tags are read', () => {
    expect(icu.parse('a{g, select, a {b} other {c}}d')).toMatchObject({
      variants: [{ value: ['abd'] }, { value: ['acd'] }],
    });
  });

  // FormatJS differs from ICU on these.
  it('follows ICU where FormatJS does not', () => {
    for (const source of ['{n, number, ::percent scale/100}', '{n, number, ::%x100}']) {
      expect(run(icu, { source, params: { n: 0.25 } })).toBe('25%');
    }
    const short = '{n, number, ::currency/EUR unit-width-short}';
    expect(run(icu, { source: short, params: { n: 5 } })).toBe('€5.00');
    const date = (style: string): unknown => run(icu, { source: `{d, ${style}}`, params: { d } });
    expect(date('date')).toBe('Nov 29, 2026');
    expect(run(icu, { source: '{d, date, short}', params: { d }, locale: 'en-GB' })).toBe(
      '29/11/2026',
    );
    expect(date('time, full')).toBe('1:05:09 PM Coordinated Universal Time');
    expect(date('time, ::jmmO')).toBe('1:05 PM GMT+0');
    expect(run(icu, { source: '{n, number, #,##0.0}', params: { n: 1234.56 } })).toBe('1,234.6');
  });

  it.each([
    ['{n, number, ::percent scale/10}', 'scale/10'],
    ['{n, number, ::permille}', 'permille'],
    ['{n, number, ::precision-increment/0.05}', 'precision-increment'],
    ['{n, number, ::sparkle}', 'sparkle'],
    ['{n, number, currency}', 'is not supported'],
    ['{n, number, ¤0.00}', 'it names no currency'],
    ['{n, number, 0.0.0}', 'more than one decimal separator'],
    ['{n, number, *x0}', 'padding'],
    ['{d, date, yyyy-MM-dd}', 'use short, medium, long, full or a skeleton'],
    ['{d, date, ::QQQ}', '"QQQ"'],
    ['{d, date, ::yMMMMMM}', '"MMMMMM"'],
    ['{d, time, ::hH}', '"H"'],
    ['{n, duration}', 'duration'],
    ['{n, spellout}', 'spellout'],
    ['{n, ago, short}', '"ago" takes no style'],
    ['Hello {{name}}', 'ICU "{" opens no argument: write {name}'],
    ['{{n, number}}', '"{" opens no argument'],
    ['Use {}', '"{" opens no argument'],
    ["It''s {", '"{" opens no argument'],
    ["'{a}' {", '"{" opens no argument'],
    ['{n, plural, other {<b>{</b>}}', '"{" opens no argument'],
    ['{n, plural, one {#}}', 'plural of "n" has no "other"'],
    ['{n, plural, other {{g, select, a {A}}}}', 'select of "g" has no "other"'],
    ['{n, number, }', 'ICU "," opens no style: write one, or drop the comma: "{n, number, }"'],
    ['{d, date,}', 'ICU "," opens no style'],
    ['{n, plural, other {{d, time,\u200E}}}', 'ICU "," opens no style'],
    ['{g, select, a {A} a {B} other {C}}', 'ICU select of "g" has "a" twice'],
    ['{g, select, a {A} b {B} other {C} b {D}}', 'ICU select of "g" has "b" twice'],
    ['{n, plural, other {A} other {B}}', 'ICU plural of "n" has "other" twice'],
    [
      '{n, plural, other {{n, selectordinal, =1 {A} =1 {B} other {C}}}}',
      'selectordinal of "n" has "=1" twice',
    ],
    ['{n, plural, =-1 {a} other {b}}', 'ICU "=-1" is no key: an exact key is 0 or more'],
    ['{n, plural, =01 {A} other {C}}', 'ICU "=01" is no key: write "=1"'],
    ['{n, plural, =1 {B} =01 {A} other {C}}', 'ICU "=01" is no key: write "=1"'],
    [
      '{n, plural, =0 {Z} other {{n, plural, =00 {A} other {C}}}}',
      'ICU "=00" is no key: write "=0"',
    ],
    ['{n, selectordinal, =0010 {A} other {C}}', 'ICU "=0010" is no key: write "=10"'],
    ["{n, plural, other {{d, date, '#x'}}}", `date style "'#x'" is not supported`],
    ["{d, date, 'x}' y}", `date style "'x}' y" is not supported`],
    ["{d, date, 'short'}", `date style "'short'" is not supported`],
    ["{n, number, '%'}", `number style "'%'" is not supported`],
    ["{n, number, #,##0'%'}", `number style "#,##0'%'" is not supported`],
    ["{n, number, '::percent'}", `number style "'::percent'" is not supported`],
    ["{n, number, 'per'cent}", `number style "'per'cent" is not supported`],
    ["{n, number, '0.000'}", `number style "'0.000'" is not supported`],
    ["{d, date, 'x}", "ICU 'x quotes the rest of the message"],
    ["{d, date, '😀x}", "ICU '😀 quotes the rest of the message"],
    ["{d, date, '", "ICU ' quotes the rest of the message"],
    [
      "{d, date, '\nx}",
      String.raw`ICU ' quotes the rest of the message: close it, or write '' for an apostrophe: "{d, date, '\nx}"`,
    ],
    ["l'{n}", "ICU '{ quotes the rest of the message"],
    ["{n, plural, other {{g, select, other {'#'{x}}}}}", "ICU '{ quotes the rest of the message"],
    ["{n, plural, other {{g, select, other {'#'}}}}", "ICU '} quotes the rest of the message"],
    ["{n, plural, other {'# items}}", "ICU '# quotes the rest of the message"],
    ["{d, date, '<x>'}", `date style "'<x>'" is not supported`],
    ['<{n, plural, other {b}}>x</{n, plural, other {b}}>', `ICU "<" opens no tag: write <b>…</b>`],
    ['<1>a</1>', `"<" opens no tag: write <b>…</b>, or '<' for the character: "<1>a</1>"`],
    ['<b c>x</b>', '"<" opens no tag'],
    ['a<b', '"<" opens no tag'],
    ['<b>x</ b>', '"<" opens no tag'],
    ["<b'>'x</b>", '"<" opens no tag'],
    ['<b>a}b</b>', `ICU "}" ends <b>: write '}' for the character`],
    ['<b>{x}}</b>', '"}" ends <b>'],
    [
      '{n, plural, other {<b>x}}</b>',
      'ICU <b> is never closed: close it in the same message or case',
    ],
    ['<b>{n, plural, other {x</b>}}', 'ICU </b> closes no open tag'],
    ['x</b>', 'ICU </b> closes no open tag: "x</b>"'],
    ['<b><i>x</b></i>', 'ICU </b> closes <i>: write </i>'],
    // FormatJS reads the name with the mark, which no style has, so formats as it would with none.
    ['{n, number, percent\u200E}', 'ICU style "percent" ends in U+200E, which FormatJS reads as'],
    ['{n, number, integer\u0085}', 'ICU style "integer" ends in U+0085'],
    ['{d, date, short\u200F }', 'ICU style "short" ends in U+200F'],
  ])('rejects %j', (source, message) => {
    expect(() => icu.parse(source)).toThrow(message);
  });

  it.each([
    [
      '{n, plural, one {#} other {#}',
      'ICU Unexpected message end at line 1 col 30 of the message: "… other {#}"',
    ],
    ['Hi\n{a b}', String.raw`ICU invalid syntax at line 2 col 4 of the message: "Hi\n{a b}"`],
    [
      'Hi\nthere\nmy friend {a b}',
      String.raw`ICU invalid syntax at line 3 col 14 of the message: "…friend {a b}"`,
    ],
    [
      '😀😀😀😀😀😀  {a b} 😀😀😀😀😀',
      'ICU invalid syntax at line 1 col 18 of the message: "…😀😀😀  {a b} 😀😀😀😀…"',
    ],
    [
      '{n, plural, other {a} =-1.5 {b}}',
      'ICU invalid syntax at line 1 col 22 of the message: "… other {a} =-1.5 {b}…"',
    ],
    [
      '{n, plural, =5.0 {a}}',
      'ICU invalid syntax at line 1 col 13 of the message: "…, plural, =5.0 {a}}"',
    ],
    [
      '{g, select, =-1 {a}}',
      'ICU invalid syntax at line 1 col 13 of the message: "…, select, =-1 {a}}"',
    ],
    ['{count =-1}', 'ICU invalid syntax at line 1 col 8 of the message: "{count =-1}"'],
    [
      '\u200E\n{n,\u200E plural, other {a}\u200F =-1.5 {b}}',
      'ICU invalid syntax at line 2 col 23 of the message: "… other {a}\u200F =-1.5 {b…"',
    ],
    // FormatJS reads U+200E right after a name as part of it.
    ['{n\u200E}', 'ICU invalid syntax at line 1 col 3 of the message: "{n\u200E}"'],
    [
      '{n, plural, one {a} =-12 {b} other {c}}',
      'ICU "=-12" is no key: an exact key is 0 or more: "…, one {a} =-12 {b} o…"',
    ],
    [
      '{n, plural, =1 {a} =-12 {b} other {c}}',
      'ICU "=-12" is no key: an exact key is 0 or more: "…l, =1 {a} =-12 {b} o…"',
    ],
    [
      "{n, plural, other {{a, b c} x {'{}}}",
      `ICU invalid syntax at line 1 col 26 of the message: "…er {{a, b c} x {'{}}…"`,
    ],
  ])('explains invalid syntax in one line: %j', (source, message) => {
    expect(() => icu.parse(source)).toThrow(new Error(message));
  });

  it('quotes no excerpt where the parser names no place', () => {
    const deep = `${'{a, select, other {'.repeat(20_000)}x${'}}'.repeat(20_000)}`;
    expect(() => icu.parse(deep)).toThrow(/^ICU Maximum call stack size exceeded$/);
  });

  const ARABIC = 'zero {a} one {b} two {c} few {d} many {e} other {f}';

  it.each([
    ['beside each other', times(14, (n) => `{n${n}, plural, one {a} other {b}}`)],
    [
      'in each other',
      `${times(14, (n) => `{n${n}, plural, one {a} other {`)}b${times(14, () => '}}')}`,
    ],
    ['of selects', times(5, (n) => `{n${n}, select, ${times(7, (k) => `k${k} {a} `)}other {b}}`)],
    ['alone', `{n, plural, ${times(10_000, (k) => `=${k} {a} `)}other {b}}`],
    [
      'that share keys',
      `${times(100, (k) => `{n, plural, =${k} {a} other {b}}`)}${times(100, (k) => `{m, plural, =${k} {a} other {b}}`)}`,
    ],
  ])('rejects over 10,000 variants of selectors %s', (_, source) => {
    expect(() => icu.parse(source)).toThrow('over 10000 variants: split the message');
  });

  it('rejects over 10,000 variants before joining nested selectors copies them', () => {
    const level = (n: number): string =>
      `{n${n}, plural, other {{n${n}, plural, ${times(10, (k) => `=${k} {a} `)}other {k}} `;
    const source = `${times(7, level)}end${times(7, () => '}}')}`;
    const start = performance.now();
    expect(() => icu.parse(source)).toThrow('over 10000 variants: split the message');
    // Joined first, seven levels took seconds and gigabytes.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it.each([
    [7776, times(5, (n) => `{n${n}, plural, ${ARABIC}}`)],
    [6, times(40, () => `{n, plural, ${ARABIC}}`)],
    [300, `{n, select, ${times(299, (k) => `k${k} {a} `)}other {b}}`],
    [3, '{n, plural, other {{g, select, a {A} other {B}}}}{g, select, b {C} other {D}}'],
    [3, '{n, plural, =0 {No items} other {{n, plural, one {# item} other {# items}}}}'],
    [3, '{n, plural, =0 {a} other {b}}{n, plural, =1 {c} other {d}}'],
    [15, times(14, (n) => `{n, plural, =${n} {a${n}} other {o}}`)],
    [4, '{n, plural, =0 {a} one {b} other {c}} {n, plural, =0 {d} few {e} other {f}}'],
    [4, '{n, plural, one {a} other {b}}{n, plural, =1 {X} other {Y}}'],
    [6, '{n, plural, =0 {a} other {{g, select, x {{n, plural, one {b} other {c}}} other {d}}}}'],
    [6, '{g, select, x {{n, plural, =0 {a} other {{n, plural, one {b} other {c}}}}} other {d}}'],
    [
      36,
      nest(
        6,
        (n, inner) => `{${n % 2 ? 'n' : 'm'}, plural, ${ARABIC.replace('{f}', `{${inner}}`)}}`,
      ),
    ],
    [28, times(14, (n) => `{n, plural, ${n ? `=${n}` : 'one'} {a${n}} other {b${n}}}`)],
    [
      26,
      nest(24, (n, inner) => `{n, plural, ${n % 2 ? `=${n}` : 'one'} {a${n}} other {${inner}}}`),
    ],
  ])('takes %i variants', (variants, source) => {
    expect(icu.parse(source)).toMatchObject({ variants: { length: variants } });
  });
});

describe('MF2, against messageformat', () => {
  it.each([
    ['Hello {$name', 'MF2 "}" is missing, at 12: "…llo {$name"'],
    ['{{unclosed', 'MF2 "}}" is missing, at 10: "{{unclosed"'],
    [
      'Pick {$x :number one=1 one=2} now, please',
      'MF2 an option is given twice: keep one, at 23: "…ber one=1 one=2} now…"',
    ],
    [
      '.input {$n :number}\n.match $n\none {{one}}',
      'MF2 .match needs a variant of "*" keys only: add * {{…}}',
    ],
    [
      '.local $x = {$y}\n.match $x\n* {{a}}',
      'MF2 .match reads a variable with no function: declare it with .input {$n :number} or :string',
    ],
  ])('explains an MF2 error in a sentence: %j', (source, message) => {
    expect(() => mf2.parse(source)).toThrow(new Error(message));
  });

  it.each([
    '{$n :number}',
    '{$n :number minimumFractionDigits=1}',
    '{$n :number useGrouping=never}',
    '{$n :number signDisplay=always}',
    '{$n :number maximumSignificantDigits=2}',
    '{$n :integer}',
    '{$n :percent}',
    '{$n :percent maximumFractionDigits=1}',
    '{$n :currency currency=USD}',
    '{$n :currency currency=USD fractionDigits=0}',
    '{$n :currency currency=USD fractionDigits=auto}',
    '{$n :currency currency=USD currencyDisplay=code useGrouping=never}',
    '{$n :unit unit=kilometer unitDisplay=long}',
    '.input {$n :number minimumFractionDigits=2} {{{$n} {$n :percent}}}',
    '.input {$n :number minimumFractionDigits=2} {{{$n :integer}}}',
  ])('formats %s', (source) => {
    for (const n of [0, 1, 0.256, 1234.5]) {
      expect(run(mf2, { source, params: { n } })).toBe(messageFormat(source, { n }));
    }
  });

  it.each([
    '{$d :date}',
    '{$d :date length=long}',
    '{$d :date fields=month-day}',
    '{$d :date fields=month-day length=long}',
    '{$d :date fields=year-month-day-weekday length=short}',
    '{$d :date fields=weekday length=long}',
    '{$d :time}',
    '{$d :time precision=hour}',
    '{$d :time precision=second}',
    '{$d :time hour12=false}',
    '{$d :time timeZoneStyle=short}',
    '{$d :datetime dateFields=month-day timePrecision=second}',
    '{$d :datetime timePrecision=hour}',
    '{$d :datetime dateFields=year-month-day dateLength=long timeZoneStyle=long}',
    '{$d :datetime timeZone=UTC}',
    '.input {$d :datetime hour12=false dateLength=long timePrecision=second} {{{$d} {$d :time}}}',
  ])('formats %s', (source) => {
    inUtc();
    expect(run(mf2, { source, params: { d } })).toBe(messageFormat(source, { d }));
  });

  it.each([
    '.input {$n :number minimumFractionDigits=1} .match $n one {{{$n} item}} * {{{$n} items}}',
    '.input {$n :integer} .match $n 1 {{exactly {$n}}} one {{one {$n}}} * {{{$n} items}}',
    '.input {$n :integer} .input {$g :string} .match $n $g 1 a {{A}} one * {{B}} * * {{C}}',
    '.input {$n :percent} .match $n 100 {{all}} one {{one}} * {{{$n}}}',
    '.input {$n :number select=exact} .match $n 1 {{one}} * {{other}}',
    '.local $m = {$n :offset subtract=1} .match $m 0 {{only {$n}}} one {{{$m} more}} * {{{$m} more}}',
    '.local $m = {$n :offset add=2} .match $m one {{{$m}}} * {{{$m} items}}',
  ])('selects by %s', (source) => {
    for (const n of [0, 1, 1.2, 0.01, 2, 5]) {
      const params = { n, g: 'a' };
      expect(run(mf2, { source, params })).toBe(messageFormat(source, params));
    }
  });

  it('selects a percentage by the number it writes', () => {
    const source = '.input {$n :percent} .match $n 29 {{exact}} * {{{$n}}}';
    expect(run(mf2, { source, params: { n: 0.29 } })).toBe('exact');
  });

  it.each([
    [
      '.input {$n :number scale=100} .match $n one {{{$n} point}} * {{{$n} points}}',
      0.01,
      '1 point',
    ],
    [
      '.input {$n :number scale=100} .match $n one {{{$n} point}} * {{{$n} points}}',
      1,
      '100 points',
    ],
    // 0.29 * 100 is 28.999999999999996.
    ['.input {$n :number scale=100} .match $n 29 {{exact}} * {{{$n}}}', 0.29, 'exact'],
    ['.input {$n :integer scale=100} .match $n 1 {{exact}} * {{{$n}}}', 0.014, 'exact'],
    ['.input {$n :percent scale=0.01} .match $n 29 {{exact}} * {{{$n}}}', 29, 'exact'],
    [
      '.input {$n :number scale=$by} .match $n one {{{$n} point}} * {{{$n} points}}',
      0.1,
      '1 point',
    ],
    [
      '.input {$n :number scale=10} .input {$by :number} .match $n $by 1 10 {{both}} * * {{{$n}}}',
      0.1,
      'both',
    ],
  ])('selects by the scaled number: %s of %d', (source, n, expected) => {
    expect(run(mf2, { source, params: { n, by: 10 } })).toBe(expected);
  });

  it('keeps :date styles, and hour12 on a styled time', () => {
    expect(dated('{$d :date style=full}')).toBe('Sunday, November 29, 2026');
    expect(dated('{$d :time style=medium hour12=false}')).toBe('13:05:09');
    expect(dated('{$d :datetime dateStyle=short timeStyle=medium}')).toBe('11/29/26, 1:05:09 PM');
    expect(dated('{$d :datetime style=long}')).toBe('November 29, 2026 at 1:05 PM');
    expect(dated('.input {$d :date style=full} {{{$d :date timeZone=UTC}}}')).toBe(
      'Sunday, November 29, 2026',
    );
    expect(dated('{$d :date weekday=long}')).toBe('Sunday');
    expect(dated('{$d :date timeZone=|Asia/Tokyo|}')).toBe('Nov 29, 2026');
  });

  it('hands a date its numbering system and hour cycle under another function', () => {
    const settings = 'numberingSystem=arab hourCycle=h23';
    expect(dated(`.input {$d :datetime ${settings}} {{{$d :time}}}`)).toBe('١٣:٠٥');
    expect(dated(`.input {$d :datetime ${settings}} {{{$d :date}}}`)).toBe('Nov ٢٩, ٢٠٢٦');
    expect(dated(`.input {$d :datetime ${settings}} {{{$d :time numberingSystem=latn}}}`)).toBe(
      '13:05',
    );
  });

  it.each([
    ['{$n :number sparkle=1}', ':number has no option "sparkle"'],
    ['{$n :number minimumFractionDigits=999}', ':number: minimumFractionDigits'],
    ['{$n :number select=few}', 'select must be one of'],
    ['{$n :currency}', ':currency: Currency code is required'],
    ['{$n :unit unit=parsec}', ':unit: Invalid unit'],
    ['{$n :integer maximumFractionDigits=1}', ':integer has no option'],
    ['{$n :offset}', ':offset needs one literal integer'],
    ['{$n :offset add=1 subtract=1}', ':offset needs one literal integer'],
    ['{$n :offset add=$x}', ':offset needs one literal integer'],
    ['{$n :offset add=|1.5|}', ':offset needs one literal integer'],
    ['{$d :date fields=year}', 'fields must be one of'],
    ['{$d :date fields=$f}', 'fields must be a literal'],
    ['{$d :date fields=weekday length=full}', 'length must be one of'],
    ['{$d :time precision=day}', 'precision must be one of'],
    ['{$d :date fields=weekday style=full}', 'style cannot be combined'],
    ['{$d :datetime dateFields=month-day dateStyle=full}', 'dateStyle cannot be combined'],
    ['{$d :datetime timePrecision=second timeStyle=short}', 'timeStyle cannot be combined'],
    ['{$d :date style=huge}', ':date: '],
    ['{$d :date style=long year=numeric}', ':date: '],
    ['{$d :datetime timeZone=Nowhere}', ':datetime: '],
    ['{$s :string upper=true}', ':string has no option "upper"'],
    [
      '.input {$n :currency currency=EUR} .match $n one {{a}} * {{b}}',
      ':currency cannot be used as a selector',
    ],
  ])('rejects %s', (source, message) => {
    expect(() => compileMessage(mf2.parse(source))).toThrow(message);
  });

  it('checks only options known at build time', () => {
    const source = '{$n :currency currency=$c fractionDigits=$f} {$n :number u:id=x}';
    expect(run(mf2, { source, params: { n: 5, c: 'EUR', f: 1 } })).toBe('€5.0 5');
  });
});
