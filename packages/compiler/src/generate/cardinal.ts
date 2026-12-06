import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Rules = Readonly<Record<string, Readonly<Record<string, string>>>>;

let cldr: Rules | undefined;

/** CLDR's cardinal rules by locale, read on first use. */
function cardinalRules(): Rules {
  if (!cldr) {
    const file = fileURLToPath(import.meta.resolve('cldr-core/supplemental/plurals.json'));
    const json = JSON.parse(readFileSync(file, 'utf8')) as {
      supplemental: { 'plurals-type-cardinal': Rules };
    };
    cldr = json.supplemental['plurals-type-cardinal'];
  }
  return cldr;
}

/** A relation for an integer, whose `v`, `w`, `f`, `t`, `c` and `e` are 0: code, or a constant. */
function relation(text: string): string | boolean {
  const match =
    /^(?<operand>[nivwftce])(?:\s*%\s*(?<mod>\d+))?\s*(?<op>!?=)\s*(?<list>[\d.,]+)$/.exec(
      text.trim(),
    );
  if (!match?.groups) {
    throw new Error(`unknown plural relation: ${text}`);
  }
  const { operand, mod, op, list = '' } = match.groups;
  const negate = op === '!=';
  const x = mod ? `n % ${mod}` : 'n';
  const tests = list.split(',').map((range): string | boolean => {
    const [from = 0, to = from] = range.split('..').map(Number);
    if (operand !== 'n' && operand !== 'i') {
      return (from <= 0 && to >= 0) !== negate;
    }
    if (from === to) {
      return `${x} ${negate ? '!==' : '==='} ${from}`;
    }
    return negate ? `${x} < ${from} || ${x} > ${to}` : `${x} >= ${from} && ${x} <= ${to}`;
  });
  // `=` holds if one range does, `!=` if none does.
  if (tests.includes(!negate)) {
    return !negate;
  }
  const code = tests.filter((t) => typeof t === 'string');
  return (
    code.map((c) => (negate && code.length > 1 ? `(${c})` : c)).join(negate ? ' && ' : ' || ') ||
    negate
  );
}

/** A CLDR condition, `… and … or …`, for an integer `n`: code, or a constant. */
function condition(rule: string): string | boolean {
  const [text = ''] = rule.split('@');
  const ors = text.split(' or ').map((and) => {
    const parts = and.split(' and ').map((r) => relation(r));
    if (parts.includes(false)) {
      return false;
    }
    const code = parts.filter((p) => typeof p === 'string');
    return (
      code.length === 0 ||
      code.map((c) => (code.length > 1 && c.includes('||') ? `(${c})` : c)).join(' && ')
    );
  });
  return ors.includes(true) || ors.filter((c) => typeof c === 'string').join(' || ') || false;
}

/** The locale, then the tags without its last subtags. */
function lineage(locale: string): Array<string> {
  const subtags = new Intl.Locale(locale).baseName.split('-');
  return subtags.map((_, i) => subtags.slice(0, subtags.length - i).join('-'));
}

const PROBES = [
  ...Array.from({ length: 1100 }, (_, n) => n),
  ...Array.from({ length: 13 }, (_, i) => 10 ** (i + 3)).flatMap((p) => [
    ...[1, 2, 5, 11, 21, 100, 101, p, p * 2, Math.floor(p / 7)].map((d) => p + d),
    p * 9 - 1,
  ]),
];

/**
 * `locale`'s cardinal plural rules for integers from 0 to 9e15, as a function's code, where they
 * match `Intl`'s at every probe; `Intl` decides elsewhere.
 */
export function integerPlurals(locale: string): string | undefined {
  if (Intl.PluralRules.supportedLocalesOf(locale).length === 0) {
    return undefined;
  }
  const rules = cardinalRules();
  const own = lineage(locale)
    .map((t) => rules[t])
    .find(Boolean);
  let code = '"other"';
  for (const [key, rule] of Object.entries({ ...own }).toReversed()) {
    const category = key.replace('pluralRule-count-', '');
    const test = category === 'other' ? false : condition(rule);
    if (test !== false) {
      code = `${test} ? ${JSON.stringify(category)} : ${code}`;
    }
  }
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval -- checks the very code the catalog gets
  const select = new Function('n', `return ${code};`) as (n: number) => string;
  const intl = new Intl.PluralRules(locale);
  return PROBES.every((n) => select(n) === intl.select(n)) ? `(n) => ${code}` : undefined;
}
