<script>
  import { ParlaLoad, ParlaProvider } from '../src/index.ts';

  let { parla, load } = $props();
</script>

<ParlaProvider {parla}>
  <ParlaLoad namespaces={load}>
    <s>ready</s>
    {#snippet pending()}<u>pending</u>{/snippet}
  </ParlaLoad>
</ParlaProvider>
