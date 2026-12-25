<script>
  import { useLocale, useParla } from '../src/index.ts';

  import { page } from './page.svelte.ts';
  import { shop } from './shop.ts';

  const locales = useLocale();
  const { t } = useParla([shop]);
</script>

<b>{page.count} {t.shop.title()} {locales.locale}</b>
