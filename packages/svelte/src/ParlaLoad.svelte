<script>
  import { untrack } from 'svelte';

  import { useSource } from './context.ts';

  let { namespaces, children, pending } = $props();
  const source = useSource();
  // The first list, for life.
  const list = untrack(() => namespaces);
  // Settled already where another instance of the catalog downloaded them.
  const loading = source.parla.load(list, source.locale);
  const loaded = loading.status === 'fulfilled';
  let ready = $state(loaded);
  let failure = $state();
  if (!loaded) {
    // oxlint-disable-next-line unicorn/prefer-top-level-await -- one would need Svelte's `experimental.async`
    void (async () => {
      try {
        await loading;
        ready = true;
      } catch (error) {
        failure = { error };
      }
    })();
  }
  // Thrown while rendering, so the nearest `<svelte:boundary>` shows it.
  const fail = (error) => {
    throw error;
  };
</script>

{#if failure}{fail(failure.error)}{:else if ready}{@render children?.()}{:else}{@render pending?.()}{/if}
