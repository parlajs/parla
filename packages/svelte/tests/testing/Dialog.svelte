<script lang="ts">
  import { ParlaLoad } from '../../src/index.ts';
  import Cart from './Cart.svelte';
  import { checkout } from '../app/src/parla/namespaces/checkout.js';
</script>

<svelte:boundary>
  <ParlaLoad namespaces={[checkout]}>
    <Cart count={2} />
    {#snippet pending()}<p>loading</p>{/snippet}
  </ParlaLoad>
  {#snippet failed(error)}<p role="alert">{(error as Error).message}</p>{/snippet}
</svelte:boundary>
