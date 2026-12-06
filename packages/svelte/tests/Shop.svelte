<script>
  import { Rich, useLocale, useParla } from '../src/index.ts';
  import { shop } from './shop.ts';

  const locales = useLocale();
  const { t } = await useParla([shop]);
</script>

{#snippet link(children)}<a href="/terms"><Rich value={children} /></a>{/snippet}

<h1>{t.shop.title()}</h1>
<p><Rich value={t.shop.terms({ name: '<b>', link: (children) => ({ snippet: link, children }) })} /></p>
<button onclick={() => locales.switchLocale(locales.locale === 'en' ? 'it' : 'en')}>{locales.locale}</button>
