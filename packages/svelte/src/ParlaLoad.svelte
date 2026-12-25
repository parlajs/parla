<script>
  import { loadShown } from '@parlajs/core/adapter';

  import { useSource } from './context.ts';

  let { namespaces, children, pending } = $props();
  const source = useSource();
  let settled = $state.raw();
  let failure = $state.raw();
  // One promise per list and locale: settled already where another instance downloaded them.
  const loading = $derived.by(() => {
    const { parla, locale } = source;
    let promise = loadShown(parla, { namespaces, locale });
    if (parla.locale !== locale) {
      // Svelte holds back a switch that landed: ready in both, its end shows no `pending`.
      const ahead = loadShown(parla, { namespaces, locale: parla.locale });
      promise = ahead.status === 'fulfilled' ? promise : Promise.all([promise, ahead]);
    }
    // oxlint-disable-next-line promise/prefer-await-to-then -- a server runs no `$effect` to await it in
    promise.then(
      () => {
        settled = promise;
      },
      (error) => {
        failure = { promise, error };
      },
    );
    return promise;
  });
  const ready = $derived(loading.status === 'fulfilled' || settled === loading);
  // Retained while shown, so a switch loads them.
  $effect(() => source.parla.retain(namespaces));
  // Thrown while rendering, so the nearest `<svelte:boundary>` shows it.
  const fail = (error) => {
    throw error;
  };

  // The template is one line, as `preserveWhitespace` would render its line breaks
</script>

<!-- oxfmt-ignore -->
{#if failure?.promise === loading}{fail(failure.error)}{:else if ready}{@render children?.()}{:else}{@render pending?.()}{/if}
