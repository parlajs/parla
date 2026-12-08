<script lang="ts">
  import { useParla } from '../../src/index.ts';
  import { checkout } from '../app/src/parla/namespaces/checkout.js';

  const { count }: { count: number } = $props();
  const { t } = useParla([checkout]);
</script>

<h1>{t.checkout.cart.items({ count })}</h1>
