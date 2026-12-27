<script>
  import { useLocale, useParla } from '../src/index.ts';

  import { shop } from './shop.ts';

  const { t } = useParla([shop]);
  const locales = useLocale();
</script>

<h1>{t.shop.title()}</h1>
<b>{locales.locales.join()}</b>
