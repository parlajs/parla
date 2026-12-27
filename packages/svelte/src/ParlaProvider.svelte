<svelte:options preserveWhitespace={false} />

<script>
  import { untrack } from 'svelte';

  import { provide } from './context.ts';

  let { parla, children } = $props();
  // One instance for life: another may not have loaded what `t` already promised.
  provide(untrack(() => parla));
</script>

{@render children?.()}
