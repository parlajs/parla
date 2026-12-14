# @parlajs/vue

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/vue
[npmVersionURL]: https://npmx.dev/package/@parlajs/vue

See it run in the [showcase](https://parlajs.github.io/parla-showcase/vue/).

Vue bindings for [Parla](https://github.com/parlajs/parla), with rich text as Vue's `VNodeChild`. An
app imports the rest, such as `matchLocale` and `Locale`, from [`@parlajs/core`](../core).

```vue
<script setup lang="ts">
import { useLocale, useParla } from '@parlajs/vue';
import { h } from 'vue';

import { checkout } from './parla/namespaces/checkout.js'; // written by `parla build`

const { t } = useParla([checkout]); // loaded by the route's loader or a <ParlaLoad>
const { locale, switchLocale } = useLocale();
const terms = () => t.checkout.terms({ link: (c) => h('a', { href: '/terms' }, [c]) });
</script>

<template>
  <p>{{ t.checkout.cart.items({ count: 3 }) }}</p>
  <p><component :is="terms" /></p>
</template>
```

Install the instance as a plugin: `createApp(App).use(createParla({ catalog }))`.

Docs: [`@parlajs/vue`](https://parlajs.github.io/parla/adapters/vue/overview/).

## License

[MIT](./LICENSE)
