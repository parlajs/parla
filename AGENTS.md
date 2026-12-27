# AGENTS.md

Rules for agents in this repo. Pending work lives in `.claude/scratch/` (untracked).

## Always

- **A change to `packages/*` carries a changeset, unasked.**
- **Run `pnpm validate` before handing work over**: it is every CI check.
- **Never hand-edit generated output** (`src/parla/`, `.tmp/`, `packages/core/docs/`): change its source and rebuild.
  The adapters' `tests/app/src/parla/` is a hand-written fixture.
- **Keep these rules true**: fix one in the change that breaks it.
- **Keep text short**: docs, comments and changesets; cut what code or a table shows.

## Layout

| Path                         |                                                            |
| ---------------------------- | ---------------------------------------------------------- |
| `packages/core`              | Runtime: locale state, lazy loading, `Intl`                |
| `packages/nextjs`            | `withParla`: builds the catalogs with Next.js              |
| `packages/react`             | `ParlaProvider`, `useParla`, `useLocale`                   |
| `packages/solid`             | Solid 2 adapter                                            |
| `packages/svelte`            | Svelte 5 adapter                                           |
| `packages/vue`               | Vue 3 adapter                                              |
| `packages/compiler`          | `parla` CLI and Vite plugin: catalogs → typed namespaces   |
| `packages/format-icu`        | ICU → MF2 data model                                       |
| `packages/format-mf2`        | MF2 → MF2 data model                                       |
| `packages/x18n-plugin-parla` | x18n plugin: catalogs, `t.ns.key()` usages, params, checks |
| `scripts/`                   | Repo tooling (`validate.ts`), via `tsconfig.scripts.json`  |
| `bench/`                     | Benchmarks against `main`, via `vitest.config.bench.ts`    |
| `site/`                      | Docs (Starlight), deployed by a release or by `site.yml`   |

Comparisons with other libraries live in `parla-benchmark`, keeping their dependencies out of here.

- **A module does one job**, and lint caps a file at 300 lines. No source
  folder is named `build`: `.gitignore` drops it.

## Design

- **One function per job, one way to call it**: `parla.load(ns[])` and `useParla(ns[])` take a
  list, even of one, and return `t` keyed by name. Tooling such as x18n follows the imports.
- **A namespace is an imported object**, `namespaces/{ns}.js` exporting `{ name, load }`: the
  bundler decides what an app ships, and its `.d.ts` types `t`. A name does not type-check.
- **Import each namespace from its own module**: a barrel cost +28 MB of types and made esbuild
  ship unused chunks.
- **`switchLocale`, not `setLocale`**: it loads first and may fail, where a `set…` from `useState` or
  `createSignal` is synchronous. It resolves `false` once a later switch took its place.
- **A switch loads what is on screen**: `useParla` and `<ParlaLoad>` retain their namespaces while
  shown, and a `load` keeps its own until a retain of them made once it loaded is released, as a
  route's loader loads for a component. Adapters load through `loadShown`, which keeps nothing: a tree
  that suspends and is removed never retains. On screen is what is kept and loaded or loading in the
  current locale: its failure rejects a switch; one that failed there fails none, as its tree shows it.
- **A failed load is forgotten at once**, so the next `load` tries again; React keeps it for its retry.
- **`t` is the proof of loading**: it has only the namespaces sure to be loaded, so `Loaded<L>` reads
  the list as a tuple, without its union elements; a child takes `Translations<typeof ns>` and a wider
  `t` satisfies it. No `ready` flags, no unchecked getters.
- **A key from data goes through `lookup(group, key)`**, whose `undefined` the types make a caller handle:
  own keys only, as an API may send `constructor`.
- **Core's API works in every framework**: a change to it passes the specs of all four adapters.
- **Each adapter follows its framework's guides**, though the adapters then differ: Vue's instance is a
  plugin, `app.use(parla)`, as Pinia's is; the others take a `ParlaProvider`, Svelte's too, as a
  `setContext` from SvelteKit's `data` warns (`state_referenced_locally`). Each exports `createParla`,
  `ParlaLoad`, `useParla`, `useLocale` and the types its `Node` changes, and nothing of core's: apps
  import the rest from `@parlajs/core`. What adapters share is in `@parlajs/core/adapter`, which apps
  never import: `createParlaWith` and its `wrapRich` and `wrapTag`, loading in a locale other than
  `parla.locale`, and the `status` and `value` of `loadShown`'s promise.
- **A route's loader or `<ParlaLoad>` loads; `useParla` reads**: Vue's and Svelte's throws, naming what
  to load, as waiting needs `<Suspense>` or `experimental.async`; React's suspends and Solid's waits.
- **React's `useParla` throws its promise, never `use`s it**: after a `use` suspends, React warns unless
  the next render calls `use` again, which stops a synchronous `act` once namespaces are loaded.
- **React's `<ParlaLoad>` renders its fallback itself**, as React holds what a `<Suspense>` reveals until
  its fallback has shown for 300 ms. It suspends only on a server, in hydration, and once its children
  show, to keep their state.
- **A switch shows no fallback**: `switchLocale` loads first, and `pending`/`error` report it.
- **An adapter whose framework may hold an update back passes `loadShown` and `loadedShown`, from
  `@parlajs/core/adapter`, the locale on screen**, from its own state: `parla.locale` is ahead of it
  meanwhile. React's store cannot be held. Svelte's reports it (`showing`), so a route's `parla.load`
  loads it too for a page mounted meanwhile; Solid's waits there for the switch anyway.
- **`t` is a plain object that follows the locale** in Solid, Svelte and Vue: a getter per namespace
  reads the locale on screen, at a signal read per message (~7 ns; ~20 ns in a Vue effect).
- **The MF2 data model is the one IR**: a format adapter only parses into it.
- **A namespace imports its format** (`format: icu`): the compiler depends on none, so an app
  installs only the syntax it writes.
- **A namespace's name is an identifier**: its export, its module and its key in `t` are one name.
- **Nothing is dropped silently**: `options/` turns every built-in function's options into `Intl`'s,
  which the runtime passes on as they are, and one it cannot honour fails the build. `formats.spec.ts`
  compares ICU with `intl-messageformat` and MF2 with `messageformat`.
- **Borrowed text keeps its language's plural rules** (`locale` in a selector's options), and the
  page's numbers and dates.
- **Locales whose code is the same share a chunk**, so a partial locale ships only what it changes. A
  borrowed plural names its language only where the two languages' rules pick apart.
- **A chunk exports `(($) => accessor)`**, one object literal; `$`'s members are short because every
  chunk repeats them. The parentheses make V8 compile it once: lazily it parses the chunk twice.
- **A group past 127 keys is one literal**, which V8 builds as a dictionary ~20× faster than as 200
  map transitions; `Object.setPrototypeOf({}, g)` has V8 make it fast once its reads are hot, for
  named reads ~25% faster. It is built in the factory's own body: a function nested in it runs ~5×
  slower. Hoisting messages out of the factory measured no faster and 40% more gzip.
- **Text messages share one function**, `t("…")`: a closure each is compiled and kept apart.
- **Integers from 0 to 9e15 skip `Intl`**: the first `NumberFormat` costs ~8 ms. The compiler lists the
  locales that allow it, `catalog.plainDigits`, as asking at run time costs as much: each with its
  separator of thousands, or `true` where only 0 to 999 are sure, as engines differ (Italian's 1000).
- **`$.pick` is for several selectors**: one compiles to a ternary or a `switch` on `$.c` or `$.s`.
- **Selectors with texts apart join them** (`factor.ts`), each run picked by its own selectors: a
  case per combination of 13 selects took 1.5 MB. Only where the variants are every combination
  once; a run over every selector, or markup crossing runs, keeps the cases.
- **Instances of one catalog and options share runtimes and accessors**, for a server's instance per
  request. Only a catalog's last eight options are kept, so options made per request free themselves.
- **A list read once is found again by walking its namespaces**, as components pass it on every render:
  a string key took 10 to 25 times longer.
- **No getter on what `createParla` returns**: V8 keeps the instance and all it closes over until a
  full collection.
- **No WeakMap value closes over its key**: V8 frees the entry only in a full collection, which
  doubled a cold start's mean. `loadShown` reads a symbol on the instance instead.
- **`core`, the adapters and `format-*` run in browsers**: no Node globals (`no-restricted-globals`).
- **What the runtime throws or warns goes through `parlaMessage`**, which marks it as Parla's.
- **`Intl` constructors go through `intl(name)`** in `intl.ts`: Hermes lacks `PluralRules`, and
  the error names the polyfill.
- **Registries carry what is global**: generated types import and augment `@parlajs/core`, never an
  adapter, one member per locale, function or tag, so two catalogs in one program add up instead of
  clashing. An adapter whose tags take more than a callback adds itself to core's `TagRegistry`.
- **Rich text's type follows the instance**: a namespace's kind reads `this['node']`, and
  `Parla<Node>` picks `Node` (`string` in core, `ReactNode` in `@parlajs/react`). Only markup takes
  `Node` (`XMessages<Node> extends XText`), and a namespace without it has a non-generic kind, so
  either instance's `t` fits it. `Translations` is `in out Node`: TypeScript cannot see `Node`
  through the kind.
- **A select's params are typed per branch** when one `:string` selector decides them: one union
  member per key, and `string`, which may hold any key, needs them all. Cost: ~2 types per such message.
- **A select takes no unlisted literal**, typed per branch or not: its `G` tells one from a `string`.
  One `G` per message, however many selects, as a union of methods with different type params is not
  callable. Cost: ~20 types per such message.
- **A namespace has one owner package**, which fixes its locales and fallbacks: an app may have
  fewer locales, not more, and one missing fails in types and at the first `load`. The runtime keys
  a namespace by its object, so two of one name (two owners, two copies) load apart; one `load` of
  both throws, as `t` holds one per name.
- **The config is `parla.config.ts`, imported by Node itself** (type stripping, no loader), or `.mts`
  where the package is not `"type": "module"`; an integer `?t=` mtime busts the module cache for
  watchers. `&c=`, a number per config file, keeps two configs from sharing a query. A resolve hook
  carries the query to what the config imports from its own folder, whose newest mtime `?t=` is.
- **`fromPattern` entries carry their `pattern`, which each load scans again**: Node never frees a
  module, so a catalog added or removed must not import the config again. It reads the config's
  folder from the import under way, so configs load one at a time.
- **A rebuild compiles only the namespaces that changed**: each is kept by its catalogs' text, its
  format's object and the rest of the config, so a config imported again that makes a format anew
  compiles them all.
- **Unused messages are reported, never cut** (`parla check --unused`): a scan that misses a read
  would cut a used message, which fails only in production. A namespace read where the scan cannot
  follow counts as read whole, and an `info` diagnostic names a file. The compiler and the x18n
  plugin share one usage scanner; x18n reports unused messages, and the plugin's scan of each
  `parla.config.ts` keeps `planUnused` from deleting one.
- **Only a hook's list is checked for namespaces never read**: a route's `load` loads for others.
- **Templates are read by their framework's compiler**, an optional peer imported on first use;
  without it a file's namespaces count as read, and a `missing-parser` warning names the peer.
- **`@parlajs/nextjs/plugin` imports the compiler only in the dev and build phases**: `next start` loads
  `next.config.ts` too, without dev dependencies. The main entry stays free of it: client code would import it.
- **A config's imports are tested in a process of their own**: under vitest, Vite resolves them, not Node.

## Commands

```sh
pnpm test             # vitest, once (`pnpm exec vitest` watches)
pnpm test:coverage    # fails under a floor in vitest.config.coverage.ts
pnpm bench            # PARLA_BASE=<main checkout> fails a branch 25% slower or 2% bigger
pnpm typecheck        # builds, then tsc
pnpm lint             # oxlint (`lint:fix`, `lint:knip`, `lint:publish`, `lint:lib-check`)
pnpm format           # oxfmt
pnpm pack:all         # tarballs in .packs/
pnpm test:floors      # tests and lib-check at each peer's floor, in a copy under .tmp/
pnpm validate         # every CI check, cheapest first (`-k` keeps going)
pnpm site:dev         # docs site; `site:build` builds it
```

- **Keep `scripts/validate.ts` in step with `.github/workflows/ci.yml`**, all but `bench`: CI runs it
  against the base on one runner, and CI OK does not need it, so a deliberate trade-off can merge.
- **`typecheck` builds first**: packages resolve siblings through their `.d.ts`.
- **The source condition is `@parlajs/source`**; vitest needs it in `ssr.resolve.conditions` too.

## Site

- **The site runs on the packages' `build/`**, as an app would: `site:build` builds them first.
- **`lint` generates the site's catalogs first** (`site:catalogs`): type-aware rules need `src/parla/`.
- **A page links `/core/loading`, without the base**: `baseLinks.ts` adds it, and `astro build` fails on a
  broken link or anchor.
- **A version a manifest holds is read from it**: `<MinVersion of="react" />` (`site/src/minVersions.ts`);
  READMEs leave it to npm's peer dependencies.
- **`site/src/markdown.ts` turns each sidebar page into Markdown**, for `@parlajs/core`'s `docs/` and
  the site's `.md` pages: a new component needs a rule there.
- **An example a spec runs is shown from the spec**: a fence's `reference="packages/…#name"`
  (`remark-code-region`) shows that file, or its `// region: name` without `expect` lines. Each
  adapter's `tests/app/` is shaped as an app.
- **`site/tsconfig.json` keeps Astro's `skipLibCheck`**: Astro's dependencies fail lib check on TS 7.

## Changesets

- **First line: a short summary, as a conventional commit with no scope** (`feat!: textDirection
  replaces direction`). Then a description only if it needs one: what changes and why, and what a
  consumer must do. `pnpm lint:changesets` checks the type; `pnpm release:version` files the entry
  under its type's section.
- **Pre-1.0, breaking is `minor`.** Each package releases on its own version, so an entry names only
  the packages it changes, but a breaking one names its dependents as `minor` too (core's the
  adapters, the compiler's `@parlajs/nextjs` and `x18n-plugin-parla`): Changesets gives them only a
  `patch`, which reaches apps still on the old version.
- **A tooling-only change may skip one**: ask the owner.

## TypeScript

TypeScript **7.x**, `oxlint-tsgolint` on the same major; strict flags in `tsconfig.base.json`.

- **Relative imports name the `.ts` file.**
- **Interface members are properties** (`readonly load: (…) => …`), never methods.
- **At most two parameters**: the rest go in one object (`createRuntime(locale, { … })`, `({ value, locale }) => …`).
- **Never widen a signature for a test; adapt the test.**
- **Consumers may keep `skipLibCheck: false`**: so does this repo, every type test, and
  `lint:lib-check`, which type-checks the built packages and a generated catalog as an app per adapter would.
- **Named exports only**, but `x18n-plugin-parla` default-exports its plugin: x18n's JSON and
  YAML configs load a plugin by name.
- **Build configs set `noCheck`**: a green build proves nothing.

## Tests

- **A test that passes without its code is a bug**: break the code, watch it fail.
- **Type tests run `tsc` over fixtures with `@ts-expect-error`** (`build.spec.ts`).
- **Fixtures go under `.tmp/`**, wiped by the spec that writes them.
- **An adapter spec fails on console output it does not assert** (`scripts/vitest-console.ts`):
  a warning means something is wrong, so fix its cause; never mute one. Vitest hides what a
  passing test prints.
- **Raise a coverage floor after adding tests; lower one only with the owner.**
- **React specs resolve loads inside `await act(async …)`**; `findBy*` alone leaves a suspended
  tree unretried.

## Comments

**State the reason, not the behaviour**, in one line. Doc blocks say what the type cannot.

## Lint and format

oxlint (type-aware) and oxfmt, from `@marcalexiei/oxlint-config` and `@marcalexiei/oxfmt-config`.

- **Each override carries its reason in `oxlint.config.ts`**; an inline disable, after `--`.
- **Read the diff after `oxlint --fix`**, then typecheck and test.
- **knip passes on a clean checkout**, with no `build/` or generated catalogs: CI runs it first.

## Dependencies

- **Renovate runs self-hosted** (`.github/workflows/renovate.yml`, `.github/renovate.json5`) and
  writes a `patch` changeset for a `dependencies` bump in `packages/*`.
- **pnpm 12.x**; `pnpm-workspace.yaml` gives each setting's reason. `allowBuilds` lists only
  packages still in the graph (`pnpm why <pkg>`).
- **`minimumReleaseAge` exempts only the first-party configs, by name**, in pnpm and Renovate, and in pnpm
  an upstream fix we wait for, by version, until it is three days old.
