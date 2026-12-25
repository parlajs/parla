<script>
  import { createParla, Rich } from '../src/index.ts';

  import { nested } from './shop.ts';

  let { catalog } = $props();
</script>

{#snippet b(children)}<b>{@render children()}</b>{/snippet}
{#snippet bare(children)}{@render children()}{/snippet}

{#await createParla({ catalog, markup: { b } }).load([nested]) then t}
  <p><Rich value={t.nested.hi({ name: 'Ann', link: bare, i: bare })} /></p>
{/await}
