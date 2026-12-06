import type { Namespace } from '@parlajs/core';
import { defineComponent, onBeforeMount, onServerPrefetch, shallowRef } from 'vue';
import type { PropType, VNodeChild } from 'vue';

import { useInstance } from './provider.ts';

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
    const ready = shallowRef(parla.value.loaded(props.namespaces) !== undefined);
    if (!ready.value) {
      // A rejection reaches `onErrorCaptured` and `errorHandler`, or fails the server render.
      const load = async (): Promise<void> => {
        await parla.value.load(props.namespaces);
        ready.value = true;
      };
      onServerPrefetch(load);
      onBeforeMount(load);
    }
    return (): VNodeChild => (ready.value ? slots['default']?.() : slots['fallback']?.());
  },
});
