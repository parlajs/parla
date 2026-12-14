<script>
  import { Rich } from '../src/index.ts';

  let { t } = $props();
</script>

{#snippet b(children)}<b>{@render children()}</b>{/snippet}
{#snippet link(children)}<a href="/x">{@render children()}</a>{/snippet}
{#snippet i(children)}<i>{@render children()}</i>{/snippet}
{#snippet bare(children)}{@render children()}{/snippet}

<p><Rich value={t.nested.hi({ name: 'Ann', b, link, i })} /></p>
<p><Rich value={t.nested.hi({ name: 'Ann', b: bare, link, i })} /></p>
