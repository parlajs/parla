<script>
  import { useParla } from '../src/index.ts';
  import Child from './Child.svelte';
  import { extra, shop } from './shop.ts';

  const { t } = await useParla([shop, extra]);
</script>

<Child {t} />
