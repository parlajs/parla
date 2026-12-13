import type { Model } from 'messageformat';

import { unmark } from './marks.ts';
import type { Marks } from './marks.ts';
import { dateFunction, numberFunction } from './styles.ts';
import { plain, splitTags } from './tags.ts';

/** ICU's whitespace that ends a skeleton, which the parser trims only where `\s` has it. */
const TRAILING_WS = /[\s\p{Pat_WS}]+$/u;

/** Ends a style's name in FormatJS, which then falls back to the default format. */
const NAME_END = /[\u0085\u200E\u200F]$/u;

function trim(style: string): string {
  if (style.startsWith('::')) {
    return style.replace(TRAILING_WS, '');
  }
  const code = NAME_END.exec(style)?.[0]
    .codePointAt(0)
    ?.toString(16)
    .toUpperCase()
    .padStart(4, '0');
  if (code) {
    const name = style.replace(TRAILING_WS, '');
    throw new Error(
      `ICU style "${name}" ends in U+${code}, which FormatJS reads as part of it: drop it`,
    );
  }
  return style;
}

/** The argument's type and style as written: the converter's own options lose part of them. */
function argument(attributes: Model.Attributes | undefined, name: string): string {
  const value = attributes?.[name];
  return value && value !== true ? value.value : '';
}

/** Maps the converter's `:mf1:*` functions onto Parla's canonical function set. */
function normalizeFunction(
  fn: Model.FunctionRef,
  { type, style }: { type: string; style: string },
): Model.FunctionRef {
  switch (type) {
    // A selector's, which has no argument.
    case '':
      return { ...fn, name: fn.name === 'mf1:plural' ? 'number' : fn.name };
    case 'number':
      return numberFunction(style);
    case 'date':
    case 'time':
      return dateFunction(type, style);
    case 'duration':
    case 'spellout':
    case 'ordinal':
      throw new Error(`ICU \`${type}\` is not supported`);
    default:
      if (style) {
        throw new Error(`"${type}" takes no style: "${style}"`);
      }
      // A custom function (`{x, capitalize}`): the compiler checks it against the config.
      return { type: 'function', name: type };
  }
}

function normalizeExpression<E extends Model.Expression>(expr: E, marks: Marks): E {
  const { attributes, ...rest } = expr;
  if (!rest.functionRef) {
    return rest as E;
  }
  const type = argument(attributes, 'mf1:argType');
  // Kept, a style's quotes fail its parser: dropped, `'%'` would read as a percent.
  const style = trim(unmark(argument(attributes, 'mf1:argStyle'), marks));
  return { ...rest, functionRef: normalizeFunction(rest.functionRef, { type, style }) } as E;
}

function normalizePattern(pattern: Model.Pattern, marks: Marks): Model.Pattern {
  const out: Model.Pattern = [];
  // Joined once each text's tags are read: `<` and `b>` of two cases form none.
  let text = '';
  const flush = (): void => {
    if (text) {
      out.push(plain(text, marks));
      text = '';
    }
  };
  for (const part of pattern) {
    if (typeof part === 'string') {
      for (const piece of splitTags(part, marks)) {
        if (typeof piece === 'string') {
          text += piece;
        } else {
          flush();
          out.push(piece);
        }
      }
    } else {
      flush();
      out.push(part.type === 'expression' ? normalizeExpression(part, marks) : part);
    }
  }
  flush();
  return out;
}

export function normalize(msg: Model.Message, marks: Marks): Model.Message {
  const declarations = msg.declarations.map((d) => ({
    ...d,
    value: normalizeExpression(d.value, marks),
  })) as Array<Model.Declaration>;
  if (msg.type === 'message') {
    return { type: 'message', declarations, pattern: normalizePattern(msg.pattern, marks) };
  }
  return {
    type: 'select',
    declarations,
    selectors: msg.selectors,
    variants: msg.variants.map((v) => ({ keys: v.keys, value: normalizePattern(v.value, marks) })),
  };
}
