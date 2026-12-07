import type { Namespace } from '@parlajs/core';
import { defineComponent, onBeforeMount, onServerPrefetch, shallowRef } from 'vue';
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
    // Settled already where another instance of the catalog downloaded them.
    const loading = parla.value.load(props.namespaces) as Promise<unknown> & { status?: string };
    const ready = shallowRef(loading.status === 'fulfilled');
    if (!ready.value) {
      // A rejection reaches `onErrorCaptured` and `errorHandler`; a server then renders the fallback.
      const load = async (): Promise<void> => {
        await loading;
        ready.value = true;
      };
      onServerPrefetch(load);
      onBeforeMount(load);
    }
    return (): VNodeChild => (ready.value ? slots['default']?.() : slots['fallback']?.());
  },
});
