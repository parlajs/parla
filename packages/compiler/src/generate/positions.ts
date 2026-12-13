import type { FormatAdapter, Position } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';

import type { CatalogText } from './read.ts';

interface Frame {
  /** An object's dotted path, `undefined` at the root: a group may be named "". */
  readonly path: string | undefined;
  /** False for an array and what is in one. */
  readonly keyed: boolean;
  readonly object: boolean;
  expectsKey: boolean;
  key: string;
  readonly keys: Set<string>;
}

/** The end of the string whose opening quote is at `start`. */
function stringEnd(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length && text[i] !== '"') {
    i += text[i] === '\\' ? 2 : 1;
  }
  return i;
}

const dotted = (path: string | undefined, key: string): string =>
  path === undefined ? key : `${path}.${key}`;

interface JsonKeys {
  /** Each dotted key's position, its last if written twice, as `JSON.parse` takes. */
  readonly positions: Map<string, Position>;
  /** Dotted keys written twice in one object, whose first `JSON.parse` drops. */
  readonly duplicates: Set<string>;
}

/** Records the key `frame` just read, written `at`. */
function addKey(frame: Frame, { at, keys }: { at: Position; keys: JsonKeys }): void {
  if (!frame.keyed) {
    return;
  }
  const key = dotted(frame.path, frame.key);
  if (frame.keys.has(frame.key)) {
    keys.duplicates.add(key);
  }
  frame.keys.add(frame.key);
  keys.positions.set(key, at);
}

/** The keys of JSON text, by dotted path. */
export function jsonKeys(text: string): JsonKeys {
  const keys: JsonKeys = { positions: new Map(), duplicates: new Set() };
  const stack: Array<Frame> = [];
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const frame = stack.at(-1);
    if (char === '\n') {
      line += 1;
      lineStart = i + 1;
    } else if (char === '"') {
      const end = stringEnd(text, i);
      if (frame?.object && frame.expectsKey) {
        frame.key = JSON.parse(text.slice(i, end + 1)) as string;
        frame.expectsKey = false;
        addKey(frame, { at: { line, column: i - lineStart + 1 }, keys });
      }
      i = end;
    } else if (char === '{' || char === '[') {
      const keyed = char === '{' && (frame === undefined || (frame.object && frame.keyed));
      stack.push({
        path: frame ? dotted(frame.path, frame.key) : undefined,
        keyed,
        object: char === '{',
        expectsKey: char === '{',
        key: '',
        keys: new Set(),
      });
    } else if (char === '}' || char === ']') {
      stack.pop();
    } else if (char === ',' && frame?.object) {
      frame.expectsKey = true;
    }
  }
  return keys;
}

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
