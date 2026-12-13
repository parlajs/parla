// The parser's native stack ends past ~1,300 nested functions in a worker thread, killing the
// process where no `catch` runs; real code nests far less.
const MAX_DEPTH = 500;
// Astro's compiler, native too, ends past ~2,000 nested elements in a worker thread.
const MAX_TAGS = 1000;
// Elements that never close.
const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;

// A tag's name, and whether it closes or closes itself; quotes in text are no strings.
const TAG = /<(?<close>\/?)(?<name>[A-Za-z][\w:.-]*)(?:[^<>]*?(?<self>\/)>)?/g;

/** Whether elements nest past what Astro's compiler can take, counted roughly. */
function tagsTooDeep(text: string): boolean {
  let nested = 0;
  for (const { groups } of text.matchAll(TAG)) {
    const own = groups?.['self'] !== undefined || VOID.test(groups?.['name'] ?? '');
    nested = Math.max(0, nested + (groups?.['close'] ? -1 : Number(!own)));
    if (nested > MAX_TAGS) {
      return true;
    }
  }
  return false;
}

/**
 * Whether brackets, or with `tags` an Astro file's elements, nest past what the parser can take,
 * counted roughly: brackets outside comments and strings, a quote in text ending at its line, and
 * a regular expression's brackets counted too.
 */
export function tooDeep(text: string, tags = false): boolean {
  if (tags && tagsTooDeep(text)) {
    return true;
  }
  let depth = 0;
  // The depth at each open `${` of a template string.
  const templates: Array<number> = [];
  let quote: string | undefined;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quote !== undefined) {
      if (c === '\\') {
        i += 1;
      } else if (c === quote || (c === '\n' && quote !== '`')) {
        quote = undefined;
      } else if (quote === '`' && c === '$' && text[i + 1] === '{') {
        templates.push(depth);
        depth += 1;
        i += 1;
        quote = undefined;
      }
    } else if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      const end = text.indexOf(text[i + 1] === '/' ? '\n' : '*/', i + 2);
      i = end === -1 ? text.length : end;
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c;
    } else if (c === '(' || c === '[' || c === '{') {
      depth += 1;
      if (depth > MAX_DEPTH) {
        return true;
      }
    } else if (c === ')' || c === ']' || c === '}') {
      depth = Math.max(0, depth - 1);
      if (c === '}' && templates.at(-1) === depth) {
        templates.pop();
        quote = '`';
      }
    }
  }
  return false;
}
