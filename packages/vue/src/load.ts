import type { Namespace } from '@parlajs/core';
import {
  computed,
  defineComponent,
  onBeforeMount,
  onScopeDispose,
  onServerPrefetch,
  shallowRef,
  watch,
} from 'vue';
import type { PropType, VNodeChild } from 'vue';

import { useInstance } from './install.ts';

/**
 * Loads the namespaces, all at once, showing the `fallback` slot meanwhile; a server waits for them,
 * without `<Suspense>`. A locale switch never shows it again, as `switchLocale` loads first.
 */
export const ParlaLoad = defineComponent({
  name: 'ParlaLoad',
  props: {
    namespaces: { type: Array as PropType<ReadonlyArray<Namespace>>, required: true },
  },
  setup(props, { slots }) {
    const parla = useInstance();
    // One promise per list and locale: settled already where another instance downloaded them.
    const loading = computed(
      // oxlint-disable-next-line typescript/promise-function-async -- `async` would hide `status`
      () => parla.value.load(props.namespaces) as Promise<unknown> & { status?: string },
    );
    const settled = shallowRef<Promise<unknown>>();
    const ready = computed(
      () => loading.value.status === 'fulfilled' || settled.value === loading.value,
    );
    // A rejection reaches `onErrorCaptured` and `errorHandler`; a server then renders the fallback.
    const load = async (): Promise<void> => {
      const promise = loading.value;
      if (!ready.value) {
        await promise;
        settled.value = promise;
      }
    };
    // Retained while shown, so a switch loads them.
    let release = parla.value.retain(props.namespaces);
    onScopeDispose(() => {
      release();
    });
    onServerPrefetch(load);
    onBeforeMount(load);
    watch(loading, async () => {
      release();
      release = parla.value.retain(props.namespaces);
      await load();
    });
    return (): VNodeChild => (ready.value ? slots['default']?.() : slots['fallback']?.());
  },
});
