import type { Marks } from './marks.ts';
import { near } from './near.ts';

const NAME = String.raw`[^\p{Pat_Syn}\p{Pat_WS}]+`;
// ICU's whitespace, which FormatJS reads as part of a name where U+200E or U+200F follows one.
const WS = String.raw`[\s\p{Pat_WS}]*`;
const NAME_WS = String.raw`[\s\u0085]*`;
/** ICU's whitespace that the parser's `\s` lacks. */
const BIDI = /[\u0085\u200E\u200F]/u;
// The parser's lexer, whose structure the scan follows.
const ARGUMENT = new RegExp(String.raw`\{${WS}${NAME}${NAME_WS}`, 'uy');
const TYPE = new RegExp(
  String.raw`,${WS}(?:(?<select>plural|select|selectordinal)${NAME_WS},${WS}|${NAME}${NAME_WS}(?<style>,${WS})?)`,
  'uy',
);
const CASE = new RegExp(
  String.raw`${WS}(?:offset${NAME_WS}:${WS}\d+${WS}|(?<negative>=-\d+)${WS}\{|(?:=\d+${WS}|${NAME}${NAME_WS})(?<open>\{)|(?<end>\}))`,
  'uy',
);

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

  /** Matches `re` at the scan's index and moves past it, its whitespace made the parser's. */
  take(re: RegExp): Partial<Record<string, string>> | undefined {
    re.lastIndex = this.i;
    const m = re.exec(this.source);
    for (const [k, char] of (m?.[0] ?? '').split('').entries()) {
      if (BIDI.test(char)) {
        this.out[this.i + k] = ' ';
      }
    }
    this.i += m?.[0].length ?? 0;
    return m ? { ...m.groups } : undefined;
  }

  /** Masks the quote opened at `i` up to its closing apostrophe. */
  quote(): void {
    const { source, out, marks } = this;
    out[this.i] = marks["'"];
    for (let j = this.i + 1; j < source.length; j += 1) {
      const char = source[j] ?? '';
      if (char === "'") {
        out[j] = marks["'"];
        if (source[j + 1] !== "'") {
          this.i = j + 1;
          return;
        }
        j += 1;
      } else if (char in marks) {
        out[j] = marks[char as keyof Marks];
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
      if (this.source[this.i] === '}') {
        const where = near(this.source, this.source.lastIndexOf(',', this.i));
        throw new Error(`ICU "," opens no style: write one, or drop the comma${where}`);
      }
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
      this.out[this.i + 1] = this.marks['#'];
    } else if (next && '{}<>#'.includes(next)) {
      this.quote();
      return;
    }
    this.i += next === "'" ? 2 : 1;
  }
}

/**
 * Reads quotes as FormatJS does, where the parser differs: `'<`, `'>`, a style's, and `'#` outside a
 * plural's case, where `#` is text too; an unclosed quote is an error. A quote becomes marks of its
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
      } else if (char === '#' && frame !== 'plural') {
        // Only a plural's own case reads `#`: the parser, not strict, reads it in a select's or a style.
        scan.out[scan.i] = marks['#'];
      }
      scan.i += 1;
    }
    if (!ok) {
      break;
    }
  }
  return scan.out.join('');
}
