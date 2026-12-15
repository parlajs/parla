# x18n-plugin-parla

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/x18n-plugin-parla
[npmVersionURL]: https://npmx.dev/package/x18n-plugin-parla

[Parla](https://github.com/parlajs/parla)'s plugin for [x18n](https://x18n.dev): it reads each
catalog under its namespace, and every `t.ns.key()` on a `t` from `useParla`, `parla.load` and the like.

```ts
import { defineConfig } from '@x18n/cli';
import parla from 'x18n-plugin-parla';

export default defineConfig({
  sourceLocale: 'en',
  locales: ['en', 'it'],
  resources: [],
  namespace: { separator: ':' },
  plugins: [parla()],
  // The config's scan keeps x18n from deleting Parla's messages.
  usage: {
    include: ['src/**/*.{ts,tsx,svelte,vue}', 'parla.config.ts'],
    exclude: ['src/parla/**'],
  },
});
```

Docs: [`x18n-plugin-parla`](https://parlajs.github.io/parla/tooling/x18n/).

## License

[MIT](./LICENSE)
