<script>
  import { ParlaLoad, ParlaProvider } from '../src/index.ts';

  let { parla, child: Child, namespace, load } = $props();
</script>

{#snippet page()}
  <svelte:boundary>
    {#if load}
      <ParlaLoad namespaces={load}>
        <Child {namespace} />
        {#snippet pending()}<u>pending</u>{/snippet}
      </ParlaLoad>
    {:else}
      <Child {namespace} />
    {/if}
    {#snippet pending()}<u>pending</u>{/snippet}
    {#snippet failed(error)}<em>{error.message}</em>{/snippet}
  </svelte:boundary>
{/snippet}

{#if parla}<ParlaProvider {parla}>{@render page()}</ParlaProvider>{:else}{@render page()}{/if}
