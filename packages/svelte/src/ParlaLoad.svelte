<script>
  import { loadShown } from '@parlajs/core/adapter';

  import { useSource } from './context.ts';

  let { namespaces, children, pending } = $props();
  const source = useSource();
  // One promise per list and locale: settled already where another instance downloaded them.
  const loading = $derived(loadShown(source.parla, { namespaces, locale: source.locale }));
  let settled = $state.raw();
  let failure = $state.raw();
  const ready = $derived(loading.status === 'fulfilled' || settled === loading);
  $effect(() => {
    const promise = loading;
    if (!ready) {
      void (async () => {
        try {
          await promise;
          settled = promise;
        } catch (error) {
          failure = { promise, error };
        }
      })();
    }
  });
  // Retained while shown, so a switch loads them.
  $effect(() => source.parla.retain(namespaces));
  // Thrown while rendering, so the nearest `<svelte:boundary>` shows it.
  const fail = (error) => {
    throw error;
  };
</script>

{#if failure?.promise === loading}{fail(failure.error)}{:else if ready}{@render children?.()}{:else}{@render pending?.()}{/if}
