import type { Namespace } from '@parlajs/core';
import { loadShown } from '@parlajs/core/adapter';
import { computed, defineComponent, onBeforeMount, onServerPrefetch, shallowRef, watch } from 'vue';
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
    const instance = parla.value;
    // A template makes a new array at each render; Vue 3.5.0 passes a computed no previous value.
    let last: ReadonlyArray<Namespace> = [];
    const namespaces = computed(() => {
      const list = props.namespaces;
      if (list.length !== last.length || list.some((ns, i) => ns !== last[i])) {
        last = list;
      }
      return last;
    });
    // Retained while shown, so a switch loads them.
    watch(
      namespaces,
      (list, _, onCleanup) => {
        onCleanup(instance.retain(list));
      },
      { immediate: true },
    );
    // Its own computed: a re-render in one locale, as at a switch's `pending`, would retry a failure.
    const locale = computed(() => parla.value.locale);
    // One promise per list and locale: settled already where another instance downloaded them.
    const loading = computed(
      // oxlint-disable-next-line typescript/promise-function-async -- `async` would hide `status`
      () =>
        loadShown(instance, {
          namespaces: namespaces.value,
          locale: locale.value,
        }) as Promise<unknown> & { status?: string },
    );
    const settled = shallowRef<Promise<unknown>>();
    const ready = computed(
      () => loading.value.status === 'fulfilled' || settled.value === loading.value,
    );
    // A rejection reaches `onErrorCaptured` and `errorHandler`; a server then renders the fallback.
    const load = async (): Promise<void> => {
      const promise = loading.value;
      if (!ready.value) {
        try {
          await promise;
          settled.value = promise;
        } catch (error) {
          // A locale or list no longer shown fails nothing.
          if (promise === loading.value) {
            throw error;
          }
        }
      }
    };
    onServerPrefetch(load);
    onBeforeMount(load);
    watch(loading, load);
    return (): VNodeChild => (ready.value ? slots['default']?.() : slots['fallback']?.());
  },
});
