# @parlajs/react

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/react
[npmVersionURL]: https://npmx.dev/package/@parlajs/react

See it run in the [showcase](https://parlajs.github.io/parla-showcase/react/).

React bindings for [Parla](https://github.com/parlajs/parla). Re-exports what an app needs from
[`@parlajs/core`](../core), with rich text as React nodes. Requires React 19.

```tsx
import { useParla } from '@parlajs/react';

import { checkout } from './parla/namespaces/checkout.js'; // written by `parla build`

function Cart() {
  const { t } = useParla([checkout]); // suspends until loaded, unless a loader or <ParlaLoad> did
  return (
    <>
      <p>{t.checkout.cart.items({ count: 3 })}</p>
      <p>{t.checkout.terms({ link: (c) => <a href="/terms">{c}</a> })}</p>
    </>
  );
}
```

Wrap the app in `<ParlaProvider parla={createParla({ catalog })}>`.

Docs: [`@parlajs/react`](https://parlajs.github.io/parla/adapters/react/overview/).

## License

[MIT](./LICENSE)
