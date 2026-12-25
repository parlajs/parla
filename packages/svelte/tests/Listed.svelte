<script>
  import { ParlaLoad } from '../src/index.ts';

  import { listed } from './page.svelte.ts';
</script>

{#if listed.shown}
  <ParlaLoad namespaces={listed.namespaces}>
    <s>{listed.namespaces.map(({ name }) => name).join()}</s>
    {#snippet pending()}<u>gate</u>{/snippet}
  </ParlaLoad>
{/if}
