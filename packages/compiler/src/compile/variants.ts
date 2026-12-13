import type { Model } from 'messageformat';

import type { MessageInfo } from './info.ts';

/** The keys the variants give selector `at`, and whether one is the catch-all `*`. */
export function keysAt(msg: Model.SelectMessage, at: number): { keys: Set<string>; open: boolean } {
  const keys = new Set<string>();
  let open = false;
  for (const v of msg.variants) {
    const key = v.keys[at];
    if (key?.type === '*') {
      open = true;
    } else if (key) {
      keys.add(key.value);
    }
  }
  return { keys, open };
}

/** A variant's keys, `null` for `*`. */
const valuesOf = (v: Model.Variant): Array<string | null> =>
  v.keys.map((k) => (k.type === '*' ? null : k.value));

function addTo<K, V>(map: Map<K, Set<V>>, key: K, values: Iterable<V>): void {
  const set = map.get(key) ?? new Set();
  map.set(key, set);
  for (const value of values) {
    set.add(value);
  }
}

/**
 * The params each key of the `:string` selector `at` needs, `null` for any other string; `undefined`
 * when every key needs the same. `shared` are read outside any variant, `reads` by each variant.
 */
function branchNeeds(
  msg: Model.SelectMessage,
  {
    at,
    shared,
    reads,
  }: { at: number; shared: ReadonlySet<string>; reads: ReadonlyArray<Set<string>> },
): Map<string | null, Set<string>> | undefined {
  const keyOf = (v: Model.Variant): string | null => {
    const key = v.keys[at];
    return !key || key.type === '*' ? null : key.value;
  };
  // A `*` variant is hidden from a key by a twin with the key in its place, and the same keys or
  // all `*` after it: the twin matches whenever it does, and ranks first. Alone, every key is one.
  const lone = msg.selectors.length === 1;
  const own = new Map<string | null, Set<string>>();
  const same = new Map<string, Set<string>>();
  const first = new Map<string, Set<string>>();
  for (const [n, v] of msg.variants.entries()) {
    const key = keyOf(v);
    addTo(own, key, reads[n] ?? []);
    if (key !== null && !lone) {
      const values = valuesOf(v);
      addTo(same, JSON.stringify(values.with(at, null)), [key]);
      if (values.every((k, j) => j <= at || k === null)) {
        addTo(first, JSON.stringify(values.slice(0, at)), [key]);
      }
    }
  }
  const open: Array<{ reads: Iterable<string>; twins: Array<Set<string> | undefined> }> = [];
  for (const [n, v] of lone ? [] : msg.variants.entries()) {
    if (keyOf(v) === null) {
      const values = valuesOf(v);
      const twins = [
        same.get(JSON.stringify(values)),
        first.get(JSON.stringify(values.slice(0, at))),
      ];
      open.push({ reads: reads[n] ?? [], twins });
    }
  }
  const needs = new Map<string | null, Set<string>>();
  for (const [key, read] of own) {
    const out = new Set([...shared, ...read]);
    for (const v of open) {
      if (key !== null && !v.twins.some((t) => t?.has(key))) {
        for (const param of v.reads) {
          out.add(param);
        }
      }
    }
    needs.set(key, out);
  }
  const sets = [...needs.values()];
  const differ = sets.some(
    (set) => set.size !== sets[0]?.size || [...set].some((p) => !sets[0]?.has(p)),
  );
  return differ ? needs : undefined;
}

/** `info.branches`, when exactly one selector is a `:string` param's. */
export function branchesOf(
  msg: Model.SelectMessage,
  {
    bindings,
    info,
    shared,
    reads,
  }: {
    bindings: ReadonlyArray<{ fn?: Model.FunctionRef; param?: string }>;
    info: MessageInfo;
    shared: ReadonlySet<string>;
    reads: ReadonlyArray<Set<string>>;
  },
): MessageInfo['branches'] {
  const strings = bindings.flatMap((b, i) =>
    b.fn?.name === 'string' && b.param ? [{ i, param: b.param }] : [],
  );
  const [only] = strings;
  const kinds = only && info.params.get(only.param);
  if (
    strings.length !== 1 ||
    !only ||
    kinds?.some((k) => k.kind !== 'select' && k.kind !== 'string' && k.kind !== 'any')
  ) {
    return undefined;
  }
  const needs = branchNeeds(msg, { at: only.i, shared, reads });
  return needs && { param: only.param, needs };
}
