# @parlajs/svelte

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/svelte
[npmVersionURL]: https://npmx.dev/package/@parlajs/svelte

See it run in the [showcase](https://parlajs.github.io/parla-showcase/svelte/).

Svelte bindings for [Parla](https://github.com/parlajs/parla). Re-exports what an app needs from
[`@parlajs/core`](../core), with rich text as data that `<Rich>` renders. Requires Svelte 5.55.1.

```svelte
<script lang="ts">
  import { Rich, useParla } from '@parlajs/svelte';
  import { checkout } from './parla/namespaces/checkout.js'; // written by `parla build`

  const { t } = useParla([checkout]); // loaded by the route's loader or a <ParlaLoad>
</script>

{#snippet link(children)}<a href="/terms"><Rich value={children} /></a>{/snippet}

<p>{t.checkout.cart.items({ count: 3 })}</p>
<Rich value={t.checkout.terms({ link: (children) => ({ snippet: link, children }) })} />
```

Wrap the app in `<ParlaProvider parla={createParla({ catalog })}>`.

Docs: [`@parlajs/svelte`](https://parlajs.github.io/parla/adapters/svelte/overview/).

## License

[MIT](./LICENSE)
