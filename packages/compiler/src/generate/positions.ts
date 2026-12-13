import type { FormatAdapter, Position } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';

import type { CatalogText } from './read.ts';

interface Frame {
  /** An object's dotted path, `undefined` at the root: a group may be named "". */
  readonly path: string | undefined;
  /** False for an array and what is in one. */
  readonly keyed: boolean;
  expectsKey: boolean;
  key: string;
  readonly keys: Set<string>;
}

/** What the walk reads, skipping the rest: a quote, a bracket, a comma or a line break. */
const TOKEN = /["{}[\],\n]/g;

/** The end of the string whose quote is at `start`, the text's if unclosed: a regex overflowed the stack. */
function stringEnd(text: string, start: number): number {
  for (
    let quote = text.indexOf('"', start + 1);
    quote !== -1;
    quote = text.indexOf('"', quote + 1)
  ) {
    let slashes = 0;
    while (text[quote - 1 - slashes] === '\\') {
      slashes += 1;
    }
    if (slashes % 2 === 0) {
      return quote + 1;
    }
  }
  return text.length;
}

/** A key's text: most have no escape to decode. */
const keyOf = (quoted: string): string =>
  quoted.length > 1 && quoted.endsWith('"') && !quoted.includes('\\')
    ? quoted.slice(1, -1)
    : (JSON.parse(quoted) as string);

const dotted = (path: string | undefined, key: string): string =>
  path === undefined ? key : `${path}.${key}`;

interface JsonKeys {
  /** Each dotted key's position, its last if written twice, as `JSON.parse` takes. */
  readonly positions: Map<string, Position>;
  /** Dotted keys written twice in one object, whose first `JSON.parse` drops. */
  readonly duplicates: Set<string>;
}

/** Walks JSON text for keys written twice, and each key's position where `positions` is given. */
function walk(text: string, positions?: Map<string, Position>): Set<string> {
  const duplicates = new Set<string>();
  const stack: Array<Frame> = [];
  let line = 1;
  let lineStart = 0;
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(text); match !== null; match = TOKEN.exec(text)) {
    const { 0: char, index: i } = match;
    const frame = stack.at(-1);
    if (char === '\n') {
      line += 1;
      lineStart = i + 1;
    } else if (char === '"') {
      TOKEN.lastIndex = stringEnd(text, i);
      if (frame?.expectsKey) {
        frame.key = keyOf(text.slice(i, TOKEN.lastIndex));
        frame.expectsKey = false;
        if (frame.keys.has(frame.key)) {
          duplicates.add(dotted(frame.path, frame.key));
        }
        frame.keys.add(frame.key);
        positions?.set(dotted(frame.path, frame.key), { line, column: i - lineStart + 1 });
      }
    } else if (char === '{' || char === '[') {
      const keyed = char === '{' && (frame?.keyed ?? true);
      stack.push({
        path: frame ? dotted(frame.path, frame.key) : undefined,
        keyed,
        expectsKey: keyed,
        key: '',
        keys: new Set(),
      });
    } else if (char === '}' || char === ']') {
      stack.pop();
    } else if (frame?.keyed) {
      frame.expectsKey = true;
    }
  }
  return duplicates;
}

/** The keys of JSON text, by dotted path. */
export function jsonKeys(text: string): JsonKeys {
  const positions = new Map<string, Position>();
  return { duplicates: walk(text, positions), positions };
}

/** Dotted keys written twice in one object of JSON text: positions cost most of the walk. */
export const duplicateKeys = (text: string): Set<string> => walk(text);

/** Adds where each diagnostic's key is written in its file, when the format can tell. */
export function placeDiagnostics(
  diagnostics: ReadonlyArray<Diagnostic>,
  {
    files,
    texts,
    adapter,
  }: {
    files: ReadonlyArray<string>;
    texts: ReadonlyArray<CatalogText>;
    adapter: FormatAdapter | undefined;
  },
): void {
  const located = new Map<string, ReadonlyMap<string, Position> | undefined>();
  const positionsIn = (file: string): ReadonlyMap<string, Position> | undefined => {
    if (!located.has(file)) {
      const text = texts[files.indexOf(file)];
      let positions: ReadonlyMap<string, Position> | undefined;
      try {
        if (typeof text === 'string') {
          positions = adapter?.parseFile ? adapter.locate?.(text) : jsonKeys(text).positions;
        }
      } catch {
        // A file that does not parse already has its diagnostic.
      }
      located.set(file, positions);
    }
    return located.get(file);
  };
  for (const d of diagnostics) {
    const position = d.file && d.key ? positionsIn(d.file)?.get(d.key) : undefined;
    if (position) {
      Object.assign(d, position);
    }
  }
}
