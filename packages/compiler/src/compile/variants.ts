import type { Model } from 'messageformat';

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

/**
 * The params each key of the `:string` selector `at` needs, `null` for any other string; `undefined`
 * when every key needs the same. `shared` are read outside any variant, `reads` by each variant.
 */
export function branchNeeds(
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
  const readBy = (match: (v: Model.Variant) => boolean): Set<string> => {
    const out = new Set(shared);
    for (const [n, v] of msg.variants.entries()) {
      for (const param of match(v) ? (reads[n] ?? []) : []) {
        out.add(param);
      }
    }
    return out;
  };
  let ids: Set<string> | undefined;
  const open = msg.variants.filter((v) => keyOf(v) === null);
  // A key reads no `*` variant with a twin that has the key in place of `*`, and the same keys or
  // all `*` after it: the twin matches whenever that one does, and ranks first.
  const covers = (key: string): boolean =>
    open.every((v) => {
      // Alone, the key's own variant is the twin.
      if (v.keys.length === 1) {
        return true;
      }
      ids ??= new Set(msg.variants.map((variant) => JSON.stringify(valuesOf(variant))));
      const same = valuesOf(v).with(at, key);
      const first = same.map((k, j) => (j > at ? null : k));
      return ids.has(JSON.stringify(same)) || ids.has(JSON.stringify(first));
    });
  const needs = new Map<string | null, Set<string>>();
  for (const key of new Set(msg.variants.map(keyOf))) {
    if (key === null) {
      needs.set(
        null,
        readBy((v) => keyOf(v) === null),
      );
      continue;
    }
    const covered = covers(key);
    needs.set(
      key,
      readBy((v) => keyOf(v) === key || (!covered && keyOf(v) === null)),
    );
  }
  const sets = [...needs.values()];
  const differ = sets.some(
    (set) => set.size !== sets[0]?.size || [...set].some((p) => !sets[0]?.has(p)),
  );
  return differ ? needs : undefined;
}
