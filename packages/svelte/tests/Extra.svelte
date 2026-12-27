<script>
  import { useLocale, useParla } from '../src/index.ts';

  import { extra } from './shop.ts';

  const locales = useLocale();
  const { t } = useParla([extra]);
</script>

<b>{t.extra.hello()} {locales.locale}</b>
