import type { Marks } from './marks.ts';
import { near } from './near.ts';

const NAME = String.raw`[^\p{Pat_Syn}\p{Pat_WS}]+`;
// The parser's lexer, whose structure the scan follows.
const ARGUMENT = new RegExp(String.raw`\{\s*${NAME}\s*`, 'uy');
const TYPE = new RegExp(
  String.raw`,\s*(?:(?<select>plural|select|selectordinal)\s*,\s*|${NAME}\s*(?<style>,)?)`,
  'uy',
);
const CASE = new RegExp(
  String.raw`\s*(?:offset\s*:\s*\d+\s*|(?<negative>=-\d+)\s*\{|(?:=\d+|${NAME})\s*(?<open>\{)|(?<end>\}))`,
  'uy',
);

const MASKED = { '<': 'lt', '{': 'open', '}': 'close', '#': 'hash' } as const;

/** A text, a plural's case (where `'#` quotes), a style (where any `'` does), or a list of cases. */
type Frame = 'text' | 'plural' | 'style' | 'select' | 'plurals';

class Scan {
  readonly source: string;
  readonly marks: Marks;
  readonly out: Array<string>;
  readonly stack: Array<Frame> = ['text'];
  i = 0;

  constructor(source: string, marks: Marks) {
    this.source = source;
    this.marks = marks;
    this.out = source.split('');
  }

  /** Matches `re` at the scan's index and moves past it. */
  take(re: RegExp): Partial<Record<string, string>> | undefined {
    re.lastIndex = this.i;
    const m = re.exec(this.source);
    this.i += m?.[0].length ?? 0;
    return m ? { ...m.groups } : undefined;
  }

  /** Masks the quote opened at `i` up to its closing apostrophe. */
  quote(): void {
    const { source, out, marks } = this;
    out[this.i] = marks.quote;
    for (let j = this.i + 1; j < source.length; j += 1) {
      const char = source[j] ?? '';
      if (char === "'") {
        out[j] = marks.quote;
        if (source[j + 1] !== "'") {
          this.i = j + 1;
          return;
        }
        j += 1;
      } else if (char in MASKED) {
        out[j] = marks[MASKED[char as keyof typeof MASKED]];
      }
    }
    // A whole code point, and no line break in a one-line error.
    const [next = ''] = source.slice(this.i + 1);
    const opener = /^[^\p{Cc}\p{Z}]?$/u.test(next) ? `'${next}` : "'";
    // FormatJS quotes to the end, which would drop an argument after `l'` silently.
    throw new Error(
      `ICU ${opener} quotes the rest of the message: close it, or write '' for an apostrophe${near(source, this.i)}`,
    );
  }

  /** Returns false where the parser will throw. */
  argument(): boolean {
    // A lone `{` is text to the parser, which `check` rejects.
    if (!this.take(ARGUMENT)) {
      return false;
    }
    if (this.source[this.i] === '}') {
      this.i += 1;
      return true;
    }
    const type = this.take(TYPE);
    if (type?.['select']) {
      this.stack.push(type['select'] === 'select' ? 'select' : 'plurals');
    } else if (type?.['style']) {
      this.stack.push('style');
    } else if (type && this.source[this.i] === '}') {
      this.i += 1;
    } else {
      return false;
    }
    return true;
  }

  /** Returns false where the parser will throw. */
  cases(frame: 'select' | 'plurals'): boolean {
    const at = this.i;
    const key = this.take(CASE);
    if (!key || (key['negative'] && frame === 'select')) {
      return false;
    }
    if (key['negative']) {
      const where = near(this.source, this.source.indexOf('=', at));
      throw new Error(`ICU "${key['negative']}" is no key: an exact key is 0 or more${where}`);
    }
    if (key['end']) {
      this.stack.pop();
    } else if (key['open']) {
      this.stack.push(frame === 'select' ? 'text' : 'plural');
    }
    return true;
  }

  /** A text's apostrophe: a quote, or text as FormatJS reads it. */
  apostrophe(plural: boolean): void {
    const next = this.source[this.i + 1] ?? '';
    if (next === '#' && !plural) {
      // FormatJS reads both as text, the parser a quote.
      this.out[this.i + 1] = this.marks.hash;
    } else if (next && '{}<>#'.includes(next)) {
      this.quote();
      return;
    }
    this.i += next === "'" ? 2 : 1;
  }
}

/**
 * Reads quotes as FormatJS does, where the parser differs: `'<`, `'>`, a style's, and `'#` outside a
 * plural's case, where `#` is text; an unclosed quote is an error. A quote becomes marks of its
 * length, which positions keep.
 */
export function quote(source: string, marks: Marks): string {
  const scan = new Scan(source, marks);
  while (scan.i < source.length) {
    const frame = scan.stack.at(-1) ?? 'text';
    const char = source[scan.i];
    let ok = true;
    if (frame === 'select' || frame === 'plurals') {
      ok = scan.cases(frame);
    } else if (char === "'" && frame === 'style') {
      scan.quote();
    } else if (char === "'") {
      scan.apostrophe(frame === 'plural');
    } else if (char === '{') {
      ok = scan.argument();
    } else {
      if (char === '}' && scan.stack.length > 1) {
        scan.stack.pop();
      } else if (char === '#' && scan.stack.findLast((f) => f !== 'style') === 'text') {
        // A select's case is text, `#` too: the parser, not strict, reads a plural's `#` there.
        scan.out[scan.i] = marks.hash;
      }
      scan.i += 1;
    }
    if (!ok) {
      break;
    }
  }
  return scan.out.join('');
}
