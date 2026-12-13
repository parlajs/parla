import type { Model } from 'messageformat';

import { Atoms, hasMarkup } from './atoms.ts';

type Key = string | null;

/** A run of a message's text that depends only on the selectors `at`, empty for constant text. */
interface Segment {
  readonly at: ReadonlyArray<number>;
  /** Each combination of `at`'s keys, the first selector's changing slowest, and its text. */
  readonly variants: ReadonlyArray<{ keys: Array<Key>; value: Model.Pattern }>;
}

/** Selectors and one text per combination of their keys, the first selector's changing slowest. */
interface Table {
  readonly at: Array<number>;
  readonly cells: Array<Int32Array>;
}

/** A key as `pick` reads it: exact numbers it reads as equal are one. */
function keyId(key: Key, numeric: boolean): string {
  if (key === null) {
    return '*';
  }
  return numeric && (key.codePointAt(0) as number) < 65 ? `=${Number(key)}` : `'${key}`;
}

/**
 * The keys each selector gives, and each variant's cell, when the variants are every combination
 * of keys once, `*` among each selector's. A combination twice would tie: `pick` takes the first.
 */
function product(
  msg: Model.SelectMessage,
  numeric: ReadonlyArray<boolean>,
): { keys: Array<Array<Key>>; index: Array<number> } | undefined {
  const ids = msg.selectors.map(() => new Map<string, number>());
  const keys: Array<Array<Key>> = msg.selectors.map(() => []);
  const places = msg.variants.map((v) =>
    v.keys.map((k, j) => {
      const key = k.type === '*' ? null : k.value;
      const id = keyId(key, numeric[j] === true);
      const known = ids[j]?.get(id);
      if (known !== undefined) {
        return known;
      }
      const list = keys[j] as Array<Key>;
      ids[j]?.set(id, list.length);
      return list.push(key) - 1;
    }),
  );
  const index = places.map((place) => {
    let n = 0;
    for (const [j, k] of place.entries()) {
      n = n * (keys[j] as Array<Key>).length + k;
    }
    return n;
  });
  const size = keys.reduce((n, list) => n * list.length, 1);
  const once = size === msg.variants.length && new Set(index).size === size;
  return once && keys.every((list) => list.includes(null)) ? { keys, index } : undefined;
}

function prefix(cells: ReadonlyArray<Int32Array>): number {
  const [first = new Int32Array()] = cells;
  let n = first.length;
  for (const cell of cells) {
    let i = 0;
    while (i < n && i < cell.length && cell[i] === first[i]) {
      i += 1;
    }
    n = i;
  }
  return n;
}

function suffix(cells: ReadonlyArray<Int32Array>, max: number): number {
  const [first = new Int32Array()] = cells;
  let n = max;
  for (const cell of cells) {
    let i = 0;
    while (i < n && cell[cell.length - 1 - i] === first[first.length - 1 - i]) {
      i += 1;
    }
    n = i;
  }
  return n;
}

function equal(a: Int32Array, b: Int32Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/** The cells' positions as each selector's key index. */
function positions(at: ReadonlyArray<number>, sizes: ReadonlyArray<number>): Array<Array<number>> {
  let out: Array<Array<number>> = [[]];
  for (const j of at) {
    out = out.flatMap((pos) => Array.from({ length: sizes[j] as number }, (_, k) => [...pos, k]));
  }
  return out;
}

/** Splits `t` into text over `head` followed by text over the rest, when it is one. */
function splitOff(t: Table, head: ReadonlySet<number>, sizes: ReadonlyArray<number>): Array<Table> {
  const at = t.at.filter((j) => head.has(j));
  const rest = t.at.filter((j) => !head.has(j));
  const index = (pos: ReadonlyArray<number>, of: ReadonlyArray<number>): number =>
    of.reduce((n, j) => n * (sizes[j] as number) + (pos[t.at.indexOf(j)] as number), 0);
  const groups = new Map<number, Array<{ cell: Int32Array; b: number }>>();
  for (const [i, pos] of positions(t.at, sizes).entries()) {
    const group = groups.get(index(pos, at)) ?? [];
    groups.set(index(pos, at), group);
    group.push({ cell: t.cells[i] as Int32Array, b: index(pos, rest) });
  }
  const heads: Array<Int32Array> = [];
  const tails: Array<Int32Array | undefined> = [];
  for (const [a, group] of groups) {
    // The longest head is the one split: any other moves text from it to every tail alike.
    const n = prefix(group.map(({ cell }) => cell));
    heads[a] = (group[0] as { cell: Int32Array }).cell.subarray(0, n);
    for (const { cell, b } of group) {
      const tail = cell.subarray(n);
      const seen = tails[b];
      if (seen && !equal(seen, tail)) {
        return [];
      }
      tails[b] = tail;
    }
  }
  return [
    { at, cells: heads },
    { at: rest, cells: tails as Array<Int32Array> },
  ];
}

/** `t` without selector `j`, when its text never depends on it. */
function without(t: Table, j: number, sizes: ReadonlyArray<number>): Table {
  const stride = t.at
    .slice(t.at.indexOf(j) + 1)
    .reduce((n, other) => n * (sizes[other] as number), 1);
  const size = sizes[j] as number;
  const keyOf = (i: number): number => Math.floor(i / stride) % size;
  const same = t.cells.every((cell, i) =>
    equal(cell, t.cells[i - keyOf(i) * stride] as Int32Array),
  );
  return same
    ? { at: t.at.filter((other) => other !== j), cells: t.cells.filter((_, i) => keyOf(i) === 0) }
    : t;
}

/** The selectors in the order their text first differs, others at their first key. */
function byPlace(t: Table, sizes: ReadonlyArray<number>): Array<number> {
  const place = new Map<number, number>();
  for (const [p, j] of t.at.entries()) {
    const stride = t.at.slice(p + 1).reduce((n, other) => n * (sizes[other] as number), 1);
    const cells = Array.from(
      { length: sizes[j] as number },
      (_, k) => t.cells[k * stride] as Int32Array,
    );
    place.set(j, prefix(cells));
  }
  return t.at.toSorted((a, b) => (place.get(a) as number) - (place.get(b) as number));
}

function factorTable(t: Table, sizes: ReadonlyArray<number>): Array<Table> {
  const start = prefix(t.cells);
  const lengths = t.cells.map((cell) => cell.length);
  const end = suffix(t.cells, Math.min(...lengths) - start);
  const first = t.cells[0] as Int32Array;
  const constant = (from: number, to: number): Table => ({
    at: [],
    cells: [first.subarray(from, to)],
  });
  let middle: Table = {
    at: t.at,
    cells: t.cells.map((cell) => cell.subarray(start, cell.length - end)),
  };
  for (const j of t.at) {
    middle = without(middle, j, sizes);
  }
  let parts = [middle];
  if (middle.at.length > 1) {
    const order = byPlace(middle, sizes);
    const heads = [
      ...order.slice(1).map((_, m) => new Set(order.slice(0, m + 1))),
      ...order.slice(1).map((j) => new Set([j])),
    ];
    for (const head of heads) {
      const split = splitOff(middle, head, sizes);
      if (split.length > 0) {
        parts = split.flatMap((part) => factorTable(part, sizes));
        break;
      }
    }
  }
  return [constant(0, start), ...parts, constant(first.length - end, first.length)].filter(
    (part) => part.at.length > 0 || (part.cells[0] as Int32Array).length > 0,
  );
}

/**
 * The message as runs of text one after another, each over its own selectors; `undefined` when one
 * run is over them all. `pick` then picks each selector's best key alone: the variants are
 * every combination of keys once, with `*` among each selector's.
 */
export function factor(
  msg: Model.SelectMessage,
  numeric: ReadonlyArray<boolean>,
): Array<Segment> | undefined {
  const combinations = msg.selectors.length > 1 ? product(msg, numeric) : undefined;
  if (!combinations) {
    return undefined;
  }
  const { keys, index } = combinations;
  const rich = hasMarkup(msg);
  const atoms = new Atoms(rich);
  const sizes = keys.map((list) => list.length);
  const cells: Array<Int32Array> = [];
  for (const [i, v] of msg.variants.entries()) {
    cells[index[i] as number] = atoms.of(v.value);
  }
  const at = msg.selectors.map((_, j) => j);
  const tables = factorTable({ at, cells }, sizes);
  // Text around one run over every selector saves less than the run's code costs.
  const whole = tables.some((t) => t.at.length === msg.selectors.length);
  // A run's markup must close within it: `$.tag` takes its children from one run.
  const apart = tables.every((t) => t.at.length === 0 || t.cells.every((c) => atoms.balanced(c)));
  if (whole || !apart) {
    return undefined;
  }
  return tables.map((table) => ({
    at: table.at,
    variants: positions(table.at, sizes).map((pos, i) => ({
      keys: pos.map((k, p) => (keys[table.at[p] as number] as Array<Key>)[k] as Key),
      value: atoms.pattern(table.cells[i] as Int32Array),
    })),
  }));
}
