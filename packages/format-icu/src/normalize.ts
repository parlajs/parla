import type { Model } from 'messageformat';

import { unmark } from './marks.ts';
import type { Marks } from './marks.ts';
import { dateFunction, numberFunction } from './styles.ts';
import { splitTags } from './tags.ts';

/** ICU's whitespace that ends a style, which the parser trims only where `\s` has it. */
const TRAILING_WS = /[\s\p{Pat_WS}]+$/u;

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
  const style = unmark(argument(attributes, 'mf1:argStyle'), marks).replace(TRAILING_WS, '');
  return { ...rest, functionRef: normalizeFunction(rest.functionRef, { type, style }) } as E;
}

function normalizePattern(pattern: Model.Pattern, marks: Marks): Model.Pattern {
  const out: Model.Pattern = [];
  for (const part of pattern) {
    if (typeof part === 'string') {
      out.push(...splitTags(part, marks));
    } else if (part.type === 'expression') {
      out.push(normalizeExpression(part, marks));
    } else {
      out.push(part);
    }
  }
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
