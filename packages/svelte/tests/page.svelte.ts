import type { Namespace } from '../src/index.ts';

interface Page {
  count: number;
  late: boolean;
  extra: boolean;
  gate: boolean;
  posts: (locale: string) => Promise<string>;
}

export const page: Page = $state({
  count: 0,
  late: false,
  extra: false,
  gate: false,
  posts: async () => Promise.resolve(''),
});

class Listed {
  shown = $state(true);
  // Raw: a deep proxy would be another object than the namespace.
  namespaces: ReadonlyArray<Namespace> = $state.raw([]);
}

/** What `Listed.svelte` shows, and loads in a `<ParlaLoad>`. */
export const listed = new Listed();
