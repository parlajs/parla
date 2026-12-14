import { cached, selecting } from './intl.ts';
import type { Select } from './intl.ts';
import { parlaMessage } from './message.ts';
import { pick } from './pick.ts';
import { text, toDate } from './text.ts';

/** Selector value computed at runtime: numeric (exact + plural category) or string. */
export type SelectorValue = { n: number; cat: string } | { s: string };

/** Helpers compiled messages call. One instance per locale. */
export interface MessageRuntime {
  readonly locale: string;
  /** Formats a value with no function annotation. */
  readonly str: (value: unknown) => string;
  /** Formats `value` with a message function (`number`, `date`, …). */
  readonly f: (name: string, value: unknown, options?: Record<string, unknown>) => string;
  /** `f('number', value)`, the commonest. */
  readonly n: (value: unknown) => string;
  /** The plural category a message's only selector picks by. */
  readonly c: (value: unknown, options?: Record<string, unknown>) => string;
  /** The text a message's only selector picks by. */
  readonly s: (value: unknown) => string;
  /** Numeric selector. */
  readonly sn: (value: unknown, options?: Record<string, unknown>) => SelectorValue;
  /** String selector. */
  readonly ss: (value: unknown) => SelectorValue;
  /** Index of the best matching variant; `null` keys are catch-alls. */
  readonly pick: (
    selectors: Array<SelectorValue>,
    variants: ReadonlyArray<ReadonlyArray<string | null>>,
  ) => number;
  /** Renders markup `name` with its children, from the call's value or the instance's default. */
  readonly tag: (
    params: Record<string, unknown>,
    name: string,
    children: Array<unknown>,
  ) => unknown;
  /** Joins message parts: a string when every part is text, otherwise the adapter's rich node. */
  readonly rich: (parts: Array<unknown>) => unknown;
}

export type WrapRich<Node> = (parts: Array<Node | string>) => Node;

/** A message function beyond the built-in ones, declared in the config's `functions`. */
export type MessageFunction = (input: MessageFunctionInput) => string;

/** A call's value and options, `{$x :name opt=…}`, and its locale. */
export interface MessageFunctionInput {
  readonly value: unknown;
  readonly options: Readonly<Record<string, unknown>>;
  readonly locale: string;
  /** `locale` then its fallbacks: pass it to `Intl`, which may lack `locale`. */
  readonly locales: ReadonlyArray<string>;
}

export interface RuntimeOptions {
  readonly wrapRich?: WrapRich<unknown> | undefined;
  /** Renders a tag from its value, which is a callback unless this says otherwise. */
  readonly wrapTag?: ((tag: unknown, children: unknown) => unknown) | undefined;
  readonly functions?: Readonly<Record<string, MessageFunction>> | undefined;
  /** What a call may leave out, declared in the config's `markup`. */
  readonly markup?: Readonly<Record<string, unknown>> | undefined;
  /** Locales `Intl` tries when it has no data for `locale`, such as `fur` in browsers. */
  readonly fallbacks?: ReadonlyArray<string> | undefined;
  /** Dates' zone unless a message sets its own; the host's when omitted. */
  readonly timeZone?: string | undefined;
  /**
   * Whether `Intl` writes 0 to 999 as JavaScript does in this locale and its fallbacks; or what it
   * puts between an integer's groups of three, where that is known too.
   */
  readonly plainDigits?: boolean | string | undefined;
}

/** A call without options; the compiler writes every other one as `Intl` takes it. */
const DATE_DEFAULTS = new Map<string, Intl.DateTimeFormatOptions>([
  ['date', { dateStyle: 'medium' }],
  ['time', { timeStyle: 'short' }],
  ['datetime', { dateStyle: 'medium', timeStyle: 'short' }],
]);

/** The number functions, and what each adds to its options. */
const NUMBER_STYLE = new Map<string, Intl.NumberFormatOptions>([
  ['number', {}],
  ['integer', { maximumFractionDigits: 0 }],
  ['currency', { style: 'currency' }],
  ['percent', { style: 'percent' }],
  ['unit', { style: 'unit' }],
]);

const NO_OPTIONS: Readonly<Record<string, unknown>> = Object.freeze({});

const asParts: WrapRich<unknown> = (parts) => parts;
const callTag = (tag: unknown, children: unknown): unknown =>
  (tag as (children: unknown) => unknown)(children);

// A bigint option would make `JSON.stringify` throw.
const keyOf = (options: Readonly<Record<string, unknown>>): string =>
  JSON.stringify(options, (_key, value: unknown) =>
    typeof value === 'bigint' ? `${value}` : value,
  );

export function createRuntime(
  locale: string,
  {
    wrapRich = asParts,
    wrapTag = callTag,
    fallbacks = [],
    timeZone,
    plainDigits = false,
    ...extensions
  }: RuntimeOptions = {},
): MessageRuntime {
  const tags = [locale, ...fallbacks];
  const zone: Intl.DateTimeFormatOptions = timeZone === undefined ? {} : { timeZone };
  const scope = `${tags.join(',')}\u0000${timeZone ?? ''}\u0000`;
  const functions = new Map(Object.entries(extensions.functions ?? {}));
  const markup = new Map(Object.entries(extensions.markup ?? {}));
  // Per runtime too: the shared cache's key costs more than `str`'s formatting around it.
  let plain: Intl.NumberFormat | undefined;
  let plainDate: Intl.DateTimeFormat | undefined;
  let cardinal: Select | undefined;
  const rules = new WeakMap<object, Select>();

  // Hoisted constant options and `NO_OPTIONS` are one object each: found by identity, no key built.
  const byOptions = new WeakMap<object, Map<string, Intl.NumberFormat | Intl.DateTimeFormat>>();
  const formatter = <K extends 'NumberFormat' | 'DateTimeFormat'>(
    ctor: K,
    name: string,
    options: Readonly<Record<string, unknown>>,
    make: (ctor: (typeof Intl)[K]) => InstanceType<(typeof Intl)[K]>,
  ): InstanceType<(typeof Intl)[K]> => {
    let named = byOptions.get(options);
    let hit = named?.get(name) as InstanceType<(typeof Intl)[K]> | undefined;
    if (!hit) {
      hit = cached(ctor, { key: scope + name + keyOf(options), make });
      if (!named) {
        named = new Map();
        byOptions.set(options, named);
      }
      named.set(name, hit);
    }
    return hit;
  };

  // Past 2 ** 53 a number has digits `String` does not write.
  const below = plainDigits === true ? 1000 : (plainDigits && 9e15) || 0;
  const plainInteger = (value: unknown): string => {
    let groups = '';
    // `isSmall`, inline: a limit passed to it, or a factory in `intl.ts`, costs 5% of a plural.
    if (typeof value === 'number' && value < below && value % 1 === 0 && 1 / value > 0) {
      let digits = String(value);
      for (; digits.length > 3; digits = digits.slice(0, -3)) {
        groups = (plainDigits as string) + digits.slice(-3) + groups;
      }
      groups = digits + groups;
    }
    return groups;
  };

  const rt: MessageRuntime = {
    locale,
    str(value) {
      // Text first, as most params are.
      if (typeof value === 'string') {
        return value;
      }
      const integer = plainInteger(value);
      if (integer) {
        return integer;
      }
      if (typeof value === 'number' || typeof value === 'bigint') {
        plain ??= cached('NumberFormat', { key: `${scope}number{}`, make: (NF) => new NF(tags) });
        if (typeof value === 'number') {
          return plain.format(value);
        }
        try {
          return plain.format(value);
        } catch {
          // Hermes formats numbers only: plain digits beat a rounded number.
          return value.toString();
        }
      }
      if (value instanceof Date) {
        plainDate ??= cached('DateTimeFormat', { key: scope, make: (DTF) => new DTF(tags, zone) });
        return plainDate.format(value);
      }
      return text(value);
    },
    f(name, value, options = NO_OPTIONS) {
      const style = NUMBER_STYLE.get(name);
      if (style) {
        const format = formatter(
          'NumberFormat',
          name,
          options,
          (NF) => new NF(tags, { ...options, ...style }),
        );
        const { offset = 0, scale = 1 } = options;
        if (typeof value === 'bigint') {
          try {
            // `Number` would round it past 2 ** 53.
            return format.format(value * BigInt(scale as number) - BigInt(offset as number));
          } catch {
            // Hermes formats numbers only, and a fractional scale is no bigint.
          }
        }
        return format.format(Number(value) * Number(scale) - Number(offset));
      }
      const defaults = DATE_DEFAULTS.get(name);
      if (defaults) {
        return formatter(
          'DateTimeFormat',
          name,
          options,
          (DTF) => new DTF(tags, { ...zone, ...(options === NO_OPTIONS ? defaults : options) }),
        ).format(toDate(value));
      }
      if (name === 'string') {
        return text(value);
      }
      const custom = functions.get(name);
      if (custom) {
        return custom({ value, options, locale, locales: tags });
      }
      throw new Error(parlaMessage(`unknown message function :${name}`));
    },
    n: (value) => plainInteger(value) || rt.f('number', value),
    c(value, options = NO_OPTIONS) {
      if (options['select'] === 'exact') {
        return '';
      }
      let select = options === NO_OPTIONS ? cardinal : rules.get(options);
      if (!select) {
        const type = options['select'] === 'ordinal' ? 'ordinal' : 'cardinal';
        // A borrowed message's plurals are those of the locale it is written in.
        const of = typeof options['locale'] === 'string' ? [options['locale'], ...tags] : tags;
        const key = `${scope}${type}${keyOf(options)}`;
        select = cached('PluralRules', {
          key,
          make: (PR) => selecting(new PR(of, { ...options, type })),
        });
        if (options === NO_OPTIONS) {
          cardinal = select;
        } else {
          rules.set(options, select);
        }
      }
      return select(Number(value) - Number(options['offset'] ?? 0));
    },
    s: text,
    sn: (value, options) => ({ n: Number(value), cat: rt.c(value, options) }),
    ss(value) {
      return { s: text(value) };
    },
    pick,
    tag(params, name, children) {
      // The compiler hands an inherited name `{ __proto__: null, ...p }`: a check here costs 30%.
      const value = params[name] ?? markup.get(name);
      const inner = rt.rich(children);
      return value === undefined ? inner : wrapTag(value, inner);
    },
    rich(parts) {
      let joined = '';
      for (const part of parts) {
        if (typeof part !== 'string') {
          return wrapRich(parts);
        }
        joined += part;
      }
      return joined;
    },
  };
  return rt;
}
