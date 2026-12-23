interface Letter {
  readonly width: number;
  readonly line: string;
}

/** The wordmark's letters, and those its other languages need, each the centre of a 9.5-wide round stroke. */
const letters: Readonly<Partial<Record<string, Letter>>> = {
  A: { width: 44, line: 'M4.75 77.25V50A17.25 17.25 0 0 1 39.25 50V77.25M20.25 61.25H39.25' },
  B: {
    width: 43,
    line: 'M20.25 55H27A11.125 11.125 0 0 1 27 77.25H16.75A12 12 0 0 1 4.75 65.25V44.75A12 12 0 0 1 16.75 32.75H25A11.125 11.125 0 0 1 25 55',
  },
  C: {
    width: 40,
    line: 'M35.25 32.75H22A17.25 17.25 0 0 0 4.75 50V60A17.25 17.25 0 0 0 22 77.25H35.25',
  },
  E: {
    width: 36,
    line: 'M31.25 32.75H16.75A12 12 0 0 0 4.75 44.75V65.25A12 12 0 0 0 16.75 77.25H31.25M20.25 55H29.25',
  },
  F: { width: 36, line: 'M31.25 32.75H16.75A12 12 0 0 0 4.75 44.75V77.25M20.25 55H29.25' },
  H: { width: 44, line: 'M4.75 32.75V77.25M39.25 32.75V77.25M20.25 55H39.25' },
  I: { width: 9.5, line: 'M4.75 32.75V77.25' },
  K: { width: 42, line: 'M4.75 32.75V77.25M35.25 32.75L20.25 55L37.25 77.25' },
  L: { width: 29, line: 'M4.75 32.75V65.25A12 12 0 0 0 16.75 77.25H24.25' },
  M: {
    width: 60.5,
    line: 'M4.75 77.25V45.5A12.75 12.75 0 0 1 30.25 45.5V63M30.25 45.5A12.75 12.75 0 0 1 55.75 45.5V77.25',
  },
  N: { width: 44, line: 'M4.75 77.25V32.75L39.25 77.25V32.75' },
  O: { width: 44, line: 'M4.75 50A17.25 17.25 0 0 1 39.25 50V60A17.25 17.25 0 0 1 4.75 60Z' },
  P: {
    width: 43,
    line: 'M4.75 77.25V44.75A12 12 0 0 1 16.75 32.75H24A14.25 14.25 0 0 1 24 61.25H20.25',
  },
  R: {
    width: 43,
    line: 'M4.75 77.25V44.75A12 12 0 0 1 16.75 32.75H24A14.25 14.25 0 0 1 24 61.25H20.25M26 61.25L37.25 77.25',
  },
  S: {
    width: 38,
    line: 'M33.25 32.75H15.875A11.125 11.125 0 0 0 15.875 55H22.125A11.125 11.125 0 0 1 22.125 77.25H4.75',
  },
  T: { width: 40, line: 'M4.75 32.75H35.25M20 32.75V77.25' },
  U: { width: 44, line: 'M4.75 32.75V60A17.25 17.25 0 0 0 39.25 60V32.75' },
  V: { width: 44, line: 'M4.75 32.75L22 77.25L39.25 32.75' },
  W: {
    width: 60.5,
    line: 'M4.75 32.75V64.5A12.75 12.75 0 0 0 30.25 64.5V47M30.25 64.5A12.75 12.75 0 0 0 55.75 64.5V32.75',
  },
  Г: { width: 36, line: 'M4.75 77.25V44.75A12 12 0 0 1 16.75 32.75H31.25' },
  И: { width: 44, line: 'M4.75 32.75V77.25L39.25 32.75V77.25' },
  Λ: { width: 44, line: 'M4.75 77.25L22 32.75L39.25 77.25' },
  Ó: {
    width: 44,
    line: 'M4.75 50A17.25 17.25 0 0 1 39.25 50V60A17.25 17.25 0 0 1 4.75 60ZM20 17L25 11',
  },
  Ş: {
    width: 38,
    line: 'M33.25 32.75H15.875A11.125 11.125 0 0 0 15.875 55H22.125A11.125 11.125 0 0 1 22.125 77.25H4.75M19 91.5L17 96',
  },
};

/** Greek and Cyrillic capitals, by code point as they look the same, and Romanian's comma below. */
const twins: Readonly<Partial<Record<string, string>>> = {
  '\u0391': 'A',
  '\u0395': 'E',
  '\u0399': 'I',
  '\u039C': 'M',
  '\u0412': 'B',
  '\u041E': 'O',
  '\u0420': 'P',
  '\u0422': 'T',
  '\u0218': 'Ş',
};

/** Between two letters: less where their shapes leave room. */
function gap(before: string, after: string): number {
  if ('PLFTГ'.includes(before) && 'AΛ'.includes(after)) {
    return 3;
  }
  if ('TVΛ'.includes(before) || 'TVΛ'.includes(after)) {
    return 5;
  }
  return 'AHIMNИU'.includes(before) ? 9 : 8;
}

interface Drawn {
  readonly width: number;
  readonly letters: ReadonlyArray<{ readonly x: number; readonly line: string }>;
}

/** @returns The word in the wordmark's letters, or nothing where one is not drawn. */
export function drawWord(text: string): Drawn | undefined {
  const drawn: Array<Drawn['letters'][number]> = [];
  let width = 0;
  let before = '';
  for (const char of text) {
    const name = twins[char] ?? char;
    const letter = letters[name];
    if (!letter) {
      return undefined;
    }
    width += before ? gap(before, name) : 0;
    drawn.push({ x: width, line: letter.line });
    width += letter.width;
    before = name;
  }
  return { width, letters: drawn };
}
