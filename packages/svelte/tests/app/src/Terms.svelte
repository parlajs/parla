<script lang="ts">
  import { Rich, useParla } from '@parlajs/svelte';
  import type { Snippet } from 'svelte';

  import { checkout } from './parla/namespaces/checkout.js';

  const { t } = useParla([checkout]);
</script>

{#snippet link(children: Snippet)}<a href="/terms">{@render children()}</a>{/snippet}

<p><Rich value={t.checkout.terms({ link })} /></p>
