/** Characters the parser would misread, and a quote's own apostrophe, which it must not see. */
const MARKED = ['<', '{', '}', '#', "'"] as const;

/** A mark of the same length for each of `MARKED`. */
export type Marks = Readonly<Record<(typeof MARKED)[number], string>>;

/** The marks of a message that holds none of them. */
const MARKS: Marks = {
  '<': '',
  '{': '',
  '}': '',
  '#': '',
  "'": '',
};
const FIRST = /[-]/u;

/** Private-use characters the message does not contain, so no text reads as a mark. */
export function marksFor(source: string): Marks {
  if (!FIRST.test(source)) {
    return MARKS;
  }
  const marks: Partial<Record<string, string>> = {};
  let code = 0xe0_00;
  for (const char of MARKED) {
    while (source.includes(String.fromCodePoint(code))) {
      code += 1;
    }
    marks[char] = String.fromCodePoint(code);
    code += 1;
  }
  return marks as Marks;
}

/** The text each mark stands for. */
export function unmark(text: string, marks: Marks): string {
  if (marks === MARKS && !FIRST.test(text)) {
    return text;
  }
  let out = text;
  for (const char of MARKED) {
    if (out.includes(marks[char])) {
      out = out.replaceAll(marks[char], char);
    }
  }
  return out;
}
