import type { FormatAdapter, Position } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';

import type { CatalogText } from './read.ts';

interface Frame {
  /** An object's dotted path, or `undefined` for an array or what is in one. */
  readonly path: string | undefined;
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

const dotted = (path: string, key: string): string => (path ? `${path}.${key}` : key);

interface JsonKeys {
  /** Each dotted key's position, its last if written twice, as `JSON.parse` takes. */
  readonly positions: Map<string, Position>;
  /** Dotted keys written twice in one object, whose first `JSON.parse` drops. */
  readonly duplicates: Set<string>;
}

function walk(text: string): JsonKeys {
  const positions = new Map<string, Position>();
  const duplicates = new Set<string>();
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
        const key = frame.path === undefined ? undefined : dotted(frame.path, frame.key);
        if (key !== undefined && frame.keys.has(frame.key)) {
          duplicates.add(key);
        }
        frame.keys.add(frame.key);
        if (key !== undefined) {
          positions.set(key, { line, column: i - lineStart + 1 });
        }
      }
      i = end;
    } else if (char === '{' || char === '[') {
      let path: string | undefined;
      if (char === '{' && frame === undefined) {
        path = '';
      } else if (char === '{' && frame?.object && frame.path !== undefined) {
        path = dotted(frame.path, frame.key);
      }
      stack.push({
        path,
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
  return { positions, duplicates };
}

export const jsonPositions = (text: string): Map<string, Position> => walk(text).positions;

export const duplicateKeys = (text: string): Set<string> => walk(text).duplicates;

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
          positions = adapter?.parseFile ? adapter.locate?.(text) : jsonPositions(text);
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
