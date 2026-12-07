<script lang="ts" generics="Props extends Record<string, unknown>">
  import type { Component } from 'svelte';

  import { ParlaProvider } from '../../src/index.ts';
  import type { Parla } from '../../src/index.ts';
  import { parla as loaded } from './parla.ts';

  // `parla` for a test's own instance
  let {
    component: Inner,
    props,
    parla = loaded,
  }: { component: Component<Props>; props: Props; parla?: Parla } = $props();
</script>

<ParlaProvider {parla}><Inner {...props} /></ParlaProvider>
