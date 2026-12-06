<script>
  import { ParlaLoad } from '../src/index.ts';

  let { namespace } = $props();
</script>

<ParlaLoad namespaces={[namespace]}>
  <s>ready</s>
  {#snippet pending()}<u>gate</u>{/snippet}
</ParlaLoad>
