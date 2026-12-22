import type { MessageInfo } from './compile/info.ts';

// Italian's `many` is for millions: asking every catalog for it would be noise.
const COMMON = Array.from({ length: 1000 }, (_, n) => n);
const CATEGORIES: ReadonlySet<string> = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

interface Rules {
  readonly rules: Intl.PluralRules;
  /** The numbers below 1000 of each category. */
  readonly numbers: ReadonlyMap<string, ReadonlyArray<string>>;
}

const known = new Map<string, Rules | undefined>();

function makeRules(locale: string, type: Intl.PluralRuleType): Rules | undefined {
  if (Intl.PluralRules.supportedLocalesOf(locale).length === 0) {
    // It would answer for the machine's own locale.
    return undefined;
  }
  const rules = new Intl.PluralRules(locale, { type });
  return { rules, numbers: Map.groupBy(COMMON.map(String), (n) => rules.select(Number(n))) };
}

/** `undefined` for a locale whose plurals `Intl` does not know. */
function rulesOf(locale: string, type: Intl.PluralRuleType): Rules | undefined {
  const key = `${locale} ${type}`;
  if (!known.has(key)) {
    known.set(key, makeRules(locale, type));
  }
  return known.get(key);
}

// Decimals, and the millions some languages set apart, beside the everyday ones.
const SAMPLE = [...COMMON, 0.1, 0.5, 1.5, 2.5, 1e6];

// Many messages ask the same.
const same = new Map<string, boolean>();

/** Whether both locales' rules put every number in the same category. */
function sameRules(a: string, b: string): boolean {
  const key = `${a} ${b}`;
  let answer = same.get(key);
  if (answer === undefined) {
    answer = (['cardinal', 'ordinal'] as const).every((type) => {
      const [one, two] = [rulesOf(a, type)?.rules, rulesOf(b, type)?.rules];
      return (
        one !== undefined &&
        two !== undefined &&
        SAMPLE.every((n) => one.select(n) === two.select(n))
      );
    });
    same.set(key, answer);
  }
  return answer;
}

/** A plural selector: its type, the keys its variants name, and whether options change its number. */
export interface PluralSelector {
  readonly type: Intl.PluralRuleType;
  readonly keys: ReadonlySet<string>;
  readonly plain: boolean;
}

/**
 * Whether a selector picks the same variants under both locales' rules: Italian's `many` is no
 * different from English where no variant names it. Not asked where options change the number, as a
 * `1.0` has rules of its own.
 */
export function samePlurals(
  [a, b]: readonly [string, string],
  { type, keys, plain }: PluralSelector,
): boolean {
  if (sameRules(a, b)) {
    return true;
  }
  const [one, two] = [rulesOf(a, type)?.rules, rulesOf(b, type)?.rules];
  if (!plain || !one || !two) {
    return false;
  }
  const named = [...keys].filter((key) => CATEGORIES.has(key)).toSorted();
  const key = `${a} ${b} ${type} ${named.join(' ')}`;
  let answer = same.get(key);
  if (answer === undefined) {
    const picked = (rules: Intl.PluralRules, n: number): string => {
      const category = rules.select(n);
      return named.includes(category) ? category : '*';
    };
    answer = SAMPLE.every((n) => picked(one, n) === picked(two, n));
    same.set(key, answer);
  }
  return answer;
}

const hasCategory = (keys: ReadonlySet<string>): boolean =>
  [...keys].some((key) => CATEGORIES.has(key));

/** The categories `locale` uses for everyday numbers that a plural leaves to its catch-all. */
export function missingPlurals(locale: string, { plurals }: MessageInfo): Array<string> {
  const missing = new Set<string>();
  // A catch-all alone is a choice: Italian's "file" is its own plural.
  for (const { type, keys } of plurals.filter((p) => hasCategory(p.keys))) {
    for (const [category, numbers] of rulesOf(locale, type)?.numbers ?? []) {
      if (category !== 'other' && !keys.has(category) && !numbers.every((n) => keys.has(n))) {
        missing.add(category);
      }
    }
  }
  return [...missing];
}
