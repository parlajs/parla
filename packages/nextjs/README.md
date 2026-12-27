# @parlajs/nextjs

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/nextjs
[npmVersionURL]: https://npmx.dev/package/@parlajs/nextjs

[Parla](https://github.com/parlajs/parla)'s Next.js plugin: `next dev` and `next build` build the
catalogs first, and in dev again on every change. It is a dependency, not a dev one: `next start` loads
it too.

```ts
// next.config.ts
import { withParla } from '@parlajs/nextjs/plugin';

export default withParla({ reactStrictMode: true });
```

Components use [`@parlajs/react`](../react).

Docs: [Next.js](https://parlajs.github.io/parla/adapters/react/nextjs/).

## License

[MIT](./LICENSE)
