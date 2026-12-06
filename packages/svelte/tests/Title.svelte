<script>
  import { useLocale, useParla } from '../src/index.ts';

  let { namespace } = $props();
  const { t } = useParla([namespace]);
  const locales = useLocale();
</script>

<h1>{t.shop.title()}</h1><b>{locales.locales.join()}</b>
