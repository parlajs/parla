# @parlajs/compiler

## 0.7.1

### 🐛 Fixes

- The usage scan reads `namespaces={` lists that never close in linear time ([#378](https://github.com/parlajs/parla/pull/378) by [@marcalexiei](https://github.com/marcalexiei))

### 🔨 Build

- Update oxc-parser to ^0.164.0 ([#360](https://github.com/parlajs/parla/pull/360) by [@parla-helper](https://github.com/apps/parla-helper))

## 0.7.0

### ✨ Features

- `runBuild` builds, logs and watches for a bundler's plugin, and `parla init` sets up Next.js with `@parlajs/nextjs` ([#368](https://github.com/parlajs/parla/pull/368) by [@marcalexiei](https://github.com/marcalexiei))

- A namespace that `useParla` lists and never reads warns ([#367](https://github.com/parlajs/parla/pull/367) by [@marcalexiei](https://github.com/marcalexiei))

  As `unused-namespace` in `parla check --unused`, and as `parla-unused-namespace` in x18n.

  A hook's result read through a member other than `.t`, as one of your own may return `t` itself, now counts its namespaces as read whole, so none of their messages is reported unused.

### 🐛 Fixes

- The usage scan frees each file once read ([#369](https://github.com/parlajs/parla/pull/369) by [@marcalexiei](https://github.com/marcalexiei))

  `parla check --unused` and x18n kept every scanned file's syntax tree in memory, about 350 MB for 1,500 files.

### 📝 Docs

- The package descriptions say that Parla is an i18n library ([#366](https://github.com/parlajs/parla/pull/366) by [@marcalexiei](https://github.com/marcalexiei))

## 0.6.1

### 🐛 Fixes

- An `import()` through an alias reaches only the namespace its file names ([#334](https://github.com/parlajs/parla/pull/334) by [@marcalexiei](https://github.com/marcalexiei))

  `import('@/pages/About')` hid every unused message; a path built at run time, ``import(`@/${page}`)``, still reaches any namespace.

### 📝 Docs

- The license covers 2026 to present ([#330](https://github.com/parlajs/parla/pull/330) by [@marcalexiei](https://github.com/marcalexiei))

## 0.6.0

### ✨ Features

- Locales whose chunks are the same share one ([#315](https://github.com/parlajs/parla/pull/315) by [@marcalexiei](https://github.com/marcalexiei))

  A namespace a locale has no message of no longer ships a copy of its fallback's. A borrowed plural names its language only where the two languages' rules pick another variant, so English text in an Italian page needs no code of its own. Run `parla build` again.

### 🐛 Fixes

- A number param takes a `bigint`, which the runtime already formats ([#312](https://github.com/parlajs/parla/pull/312) by [@marcalexiei](https://github.com/marcalexiei))

  A custom `'number'` function may get one too: `Number(value)` where `Intl` takes numbers only. Run `parla build` again.

- `:time` and `:date` keep the `numberingSystem` and `hourCycle` of the variable they format ([#311](https://github.com/parlajs/parla/pull/311) by [@marcalexiei](https://github.com/marcalexiei))

  `.input {$d :datetime hourCycle=h23} {{{$d :time}}}` dropped them. Run `parla build` again.

- A plural selects by the number `scale` writes ([#310](https://github.com/parlajs/parla/pull/310) by [@marcalexiei](https://github.com/marcalexiei))

  `{$n :number scale=100}` with `n: 0.01` wrote "1 points". Run `parla build` again.

## 0.5.1

### 🐛 Fixes

- `fromPattern` reads its own config's folder when two config loads overlap, as two rebuilds of the Vite plugin may ([#290](https://github.com/parlajs/parla/pull/290) by [@marcalexiei](https://github.com/marcalexiei))

- **deps:** Update oxc-parser to ^0.162.0 ([#288](https://github.com/parlajs/parla/pull/288) by [@marcalexiei](https://github.com/marcalexiei))

## 0.5.0

### 💥 Breaking changes

- Generated types import and augment `@parlajs/core`, and adapters re-export nothing of it ([#273](https://github.com/parlajs/parla/pull/273) by [@marcalexiei](https://github.com/marcalexiei))

  List `@parlajs/core` in the app's dependencies, import its names from it, and delete `runtime` from `parla.config.ts`.

  ```diff
    // parla.config.ts
    export default defineConfig({
  -   runtime: '@parlajs/react',
      …
    });
  ```

  ```diff
  - import { matchLocale, textDirection, type Locale } from '@parlajs/react';
  + import { matchLocale, textDirection, type Locale } from '@parlajs/core';
    import { useParla } from '@parlajs/react';
  ```

- Generated types import `Markup` from the runtime, so a tag's param follows the adapter ([#271](https://github.com/parlajs/parla/pull/271) by [@marcalexiei](https://github.com/marcalexiei))

  Upgrade `@parlajs/core` with the compiler, then run `parla build`: generated namespaces need the new core.

  ```diff
  - type Markup<Node> = (children: Node) => Node;
  + import type { Markup } from '@parlajs/core';
  ```

- A namespace imports its format, and `fromPattern` finds namespaces from a path pattern ([#274](https://github.com/parlajs/parla/pull/274) by [@marcalexiei](https://github.com/marcalexiei))

  Delete `formats` and pass the format itself. A namespace's name must be an identifier: list a file whose name is not one by hand, under another. `fromPattern` replaces listing catalogs from disk, and a watcher follows it without importing the config again.

  ```diff
    import { icu } from '@parlajs/format-icu';

    export default defineConfig({
  -   formats: { icu },
      namespaces: {
  -     checkout: { format: 'icu', path: 'locales/{locale}/checkout.json' },
  -     'scope-audit': { format: 'icu', path: 'locales/{locale}/scope-audit.json' },
  +     checkout: { format: icu, path: 'locales/{locale}/checkout.json' },
  +     scopeAudit: { format: icu, path: 'locales/{locale}/scope-audit.json' },
      },
    });
  ```

  ```diff
  - import { readdirSync } from 'node:fs';
  - import { defineConfig } from '@parlajs/compiler';
  + import { defineConfig, fromPattern } from '@parlajs/compiler';

    export default defineConfig({
  -   formats: { icu },
  -   namespaces: Object.fromEntries(
  -     readdirSync('locales/en').map((f) => [f.slice(0, -5), { format: 'icu', path: `locales/{locale}/${f}` }]),
  -   ),
  +   namespaces: fromPattern('locales/{locale}/{namespace}.json', icu),
    });
  ```

## 0.4.0

### 💥 Breaking changes

- Only `parla check --unused` reports unused messages ([#264](https://github.com/parlajs/parla/pull/264) by [@marcalexiei](https://github.com/marcalexiei))

  No build cuts them.
  Drop `usage.prune` and run `parla check --unused`, which needs `usage`: `check` and `build` no longer warn `unused-key`. `build()` takes `unused: true` in place of `usage: true`. A namespace read where the scan cannot follow is reported as `unfollowed-read`, whose `level` is `'info'`.

- `scanUsages` and `frozenReads` return promises ([#268](https://github.com/parlajs/parla/pull/268) by [@marcalexiei](https://github.com/marcalexiei))

  Both come from `@parlajs/compiler/usage`: await them.

### ✨ Features

- The usage scan reads `.astro` files with Astro's compiler ([#268](https://github.com/parlajs/parla/pull/268) by [@marcalexiei](https://github.com/marcalexiei))

  It comes through `astro` 7.3 or later, an optional peer: with an older one or none, what each names counts as read, and `missing-parser` warns.

- The usage scan reads `.svelte` files with `svelte/compiler` ([#268](https://github.com/parlajs/parla/pull/268) by [@marcalexiei](https://github.com/marcalexiei))

  It is an optional peer: without it, what each names counts as read, and `missing-parser` (x18n: `parla-missing-parser`) warns.

- The usage scan reads `.vue` files with `vue/compiler-sfc` ([#268](https://github.com/parlajs/parla/pull/268) by [@marcalexiei](https://github.com/marcalexiei))

  It is an optional peer: without it, what each names counts as read, and `missing-parser` warns.

### 🐛 Fixes

- A select's params are typed per branch after or in a plural ([#257](https://github.com/parlajs/parla/pull/257) by [@marcalexiei](https://github.com/marcalexiei))

  They are typed as when the select comes first, and a key needs only the `*` variants it can reach.

- A select's `"other"` needs only its catch-all branch's params ([#257](https://github.com/parlajs/parla/pull/257) by [@marcalexiei](https://github.com/marcalexiei))

  It needed every branch's.

- A key written twice in one JSON object is a `key-conflict` error ([#257](https://github.com/parlajs/parla/pull/257) by [@marcalexiei](https://github.com/marcalexiei))

  `JSON.parse` kept the last silently.

- An `@` in a message starts no JSDoc tag on its key ([#257](https://github.com/parlajs/parla/pull/257) by [@marcalexiei](https://github.com/marcalexiei))

  Where it did, `@deprecated` struck the key through.

- `parla-unloaded-namespace` takes no `{ [name]: […] }` for a `namespaces` option ([#264](https://github.com/parlajs/parla/pull/264) by [@marcalexiei](https://github.com/marcalexiei))

- `parla check --unused` reads names that start with a dot ([#264](https://github.com/parlajs/parla/pull/264) by [@marcalexiei](https://github.com/marcalexiei))

  It skips `.git`, warns of an `include` that matches no file, and excludes a folder written with a trailing slash.

- `usage.exclude` skips `node_modules` wherever `include` reaches ([#264](https://github.com/parlajs/parla/pull/264) by [@marcalexiei](https://github.com/marcalexiei))

  It skips a glob led by `**` there too, as in `../shared`.

- `usage.exclude` applies in a folder whose path holds glob characters ([#264](https://github.com/parlajs/parla/pull/264) by [@marcalexiei](https://github.com/marcalexiei))

  One such character is `[`.

- The usage scan follows more of the ways a namespace is loaded ([#264](https://github.com/parlajs/parla/pull/264) by [@marcalexiei](https://github.com/marcalexiei))

  It follows one loaded by a dropped `load`, a `namespaces` prop or option, or a list built elsewhere. It reads no key from a React hook's dependency array, and skips a `.load` on an installed package that depends on no Parla package, `yaml.load(text)`.

- The usage scan reads more of Vue, Svelte and Astro templates ([#264](https://github.com/parlajs/parla/pull/264) by [@marcalexiei](https://github.com/marcalexiei))

- The usage scan keeps whole more namespaces ([#264](https://github.com/parlajs/parla/pull/264) by [@marcalexiei](https://github.com/marcalexiei))

  It keeps whole one passed on through `arguments`, imported by `import x = require(…)`, loaded by `createRequire`, or named with another extension or a query, and reads a file nested too deeply to scan as one it cannot parse.

### ⚡️ Performance

- A select's params per branch are found in time linear in its keys ([#257](https://github.com/parlajs/parla/pull/257) by [@marcalexiei](https://github.com/marcalexiei))

  10,000 keys took 2 s.

- A rebuild in watch mode takes 15% less time ([#269](https://github.com/parlajs/parla/pull/269) by [@marcalexiei](https://github.com/marcalexiei))

  `Intl` is asked about a locale's digits once.

- The usage scan takes 7% less time ([#269](https://github.com/parlajs/parla/pull/269) by [@marcalexiei](https://github.com/marcalexiei))

- Independent selectors join their texts ([#267](https://github.com/parlajs/parla/pull/267) by [@marcalexiei](https://github.com/marcalexiei))

  A message joins them one after another, instead of writing a case per combination: 13 two-way selects took 1.5 MB, and take under 1 kB.

### 📝 Docs

- The READMEs cover every framework adapter ([#252](https://github.com/parlajs/parla/pull/252) by [@marcalexiei](https://github.com/marcalexiei))

## 0.3.0

### ✨ Features

- `parla check --gaps` reports gaps in locales with a fallback ([#239](https://github.com/parlajs/parla/pull/239) by [@marcalexiei](https://github.com/marcalexiei))

## 0.2.1

### 📝 Docs

- Each adapter's pages live under `adapters/<framework>/` ([#227](https://github.com/parlajs/parla/pull/227) by [@marcalexiei](https://github.com/marcalexiei))

## 0.2.0

### 💥 Breaking changes

- `createParla` checks the format of `catalog.js` ([#196](https://github.com/parlajs/parla/pull/196) by [@marcalexiei](https://github.com/marcalexiei))

  Run `parla build` after upgrading; a `Catalog` written by hand needs `format: 1`. The runtime internals leave the public API: `createRuntime`, `Loader`, `MessageFactory`, `MessageModule`, `MessageRuntime`, `RuntimeOptions` and `SelectorValue` are no longer exported.

- `useParla` is synchronous in Vue and Svelte ([#219](https://github.com/parlajs/parla/pull/219) by [@marcalexiei](https://github.com/marcalexiei))

  Load first, in a route's loader or a `<ParlaLoad>`; otherwise `useParla` throws, naming what to load.
  Remove the `await` before `useParla`: Vue still compiles one, and keeps `setup` async. Neither
  `<Suspense>` in Vue nor `experimental.async` in Svelte is needed any longer.

### ✨ Features

- `@parlajs/core` ships its docs for coding agents ([#178](https://github.com/parlajs/parla/pull/178) by [@marcalexiei](https://github.com/marcalexiei))

  They are in `docs/`, and `parla init` points `AGENTS.md` at them.

- `parla --version` ([#207](https://github.com/parlajs/parla/pull/207) by [@marcalexiei](https://github.com/marcalexiei))

  An unknown command is named before the help, counts of one are singular, and a format package the config imports but nobody installed says to install it.

- Diagnostics give the line and column of their key ([#202](https://github.com/parlajs/parla/pull/202) by [@marcalexiei](https://github.com/marcalexiei))

  They are printed as `file:line:column`, and the Vite overlay links the first error to it.

- `parla init` puts `parla build` before a `tsc` build script ([#198](https://github.com/parlajs/parla/pull/198) by [@marcalexiei](https://github.com/marcalexiei))

  Without it, `tsc` fails on a clean checkout of a Vite app.

- `parla init` prints the scripts and the guide for a Next.js app ([#201](https://github.com/parlajs/parla/pull/201) by [@marcalexiei](https://github.com/marcalexiei))

- A custom function of kind `'list'` takes an array of strings ([#204](https://github.com/parlajs/parla/pull/204) by [@marcalexiei](https://github.com/marcalexiei))

  It is for `Intl.ListFormat`.

- A message named `then` warns (`then-key`) ([#206](https://github.com/parlajs/parla/pull/206) by [@marcalexiei](https://github.com/marcalexiei))

  It makes its group a thenable that `await` never settles.

- `usage` in the config reports unused messages as `unused-key` ([#211](https://github.com/parlajs/parla/pull/211) by [@marcalexiei](https://github.com/marcalexiei))

  With `prune`, `parla build` leaves them out of the chunks.

### 🐛 Fixes

- An unknown config key fails with the nearest known key ([#199](https://github.com/parlajs/parla/pull/199) by [@marcalexiei](https://github.com/marcalexiei))

  So does a key of the wrong type, and `-c` naming a missing file is a config error.

- MF2 markup with options fails the build ([#216](https://github.com/parlajs/parla/pull/216) by [@marcalexiei](https://github.com/marcalexiei))

  A renderer takes only its children: pass each option's value as a param instead.

- A message that names both markup and a param fails the build ([#215](https://github.com/parlajs/parla/pull/215) by [@marcalexiei](https://github.com/marcalexiei))

  A call could not pass the markup.

### ⚡️ Performance

- A chunk's text messages share one function ([#218](https://github.com/parlajs/parla/pull/218) by [@marcalexiei](https://github.com/marcalexiei))

  A group past 127 keys is one literal: less heap, and a faster first load.

### 📝 Docs

- Each package's `homepage` is its page on the docs site ([#209](https://github.com/parlajs/parla/pull/209) by [@marcalexiei](https://github.com/marcalexiei))

  `parla --help` names `AGENTS.md` under `init`.

## 0.1.0

### ✨ Features

- Initial release ([#46](https://github.com/parlajs/parla/pull/46) by [@marcalexiei](https://github.com/marcalexiei))
