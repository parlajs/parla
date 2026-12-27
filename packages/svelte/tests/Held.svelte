<script>
  import Extra from './Extra.svelte';
  import Listed from './Listed.svelte';
  import { page } from './page.svelte.ts';
  import Posts from './Posts.svelte';
  import Probe from './Probe.svelte';
</script>

<svelte:boundary>
  <Posts />
  {#snippet pending()}...{/snippet}
</svelte:boundary>
<Probe />
{#if page.late}
  <svelte:boundary>
    <Probe />
    {#snippet pending()}...{/snippet}
  </svelte:boundary>
{/if}
{#if page.extra}
  <svelte:boundary>
    <Extra />
    {#snippet failed(error)}<em>{error.message}</em>{/snippet}
  </svelte:boundary>
{/if}
{#if page.gate}<Listed />{/if}
