# @parlajs/x18n-plugin

## 0.2.1

### Patch Changes

- Updated dependencies [[`5816a40`](https://github.com/parlajs/parla/commit/5816a40680f359832b4c6a29d7ac4ec9486f1d5f)]:
  - @parlajs/compiler@0.3.0

## 0.2.0

### Minor Changes

- [#219](https://github.com/parlajs/parla/pull/219) [`a57acbc`](https://github.com/parlajs/parla/commit/a57acbc00b0600a779aabd25427428b21fa1c6b7) - feat!: remove `useParlaLoaded`

  Load in a route's loader or a `<ParlaLoad>`, then call `useParla`.

- [#219](https://github.com/parlajs/parla/pull/219) [`a57acbc`](https://github.com/parlajs/parla/commit/a57acbc00b0600a779aabd25427428b21fa1c6b7) - feat: `parla-unloaded-namespace` warns of a namespace a Vue or Svelte `useParla` reads and no code loads

### Patch Changes

- [#178](https://github.com/parlajs/parla/pull/178) [`8f0b6f0`](https://github.com/parlajs/parla/commit/8f0b6f0936f5cd9baca26af8935d6541a21a4699) - feat: `@parlajs/core` ships the docs in `docs/` for coding agents, and `parla init` points `AGENTS.md` at them

- [#209](https://github.com/parlajs/parla/pull/209) [`3a5bca4`](https://github.com/parlajs/parla/commit/3a5bca4887a1e38df5fb4b53985500cfb98c619a) - docs: each package's `homepage` is its page on the docs site, and `parla --help` names `AGENTS.md` under `init`

- [#219](https://github.com/parlajs/parla/pull/219) [`a57acbc`](https://github.com/parlajs/parla/commit/a57acbc00b0600a779aabd25427428b21fa1c6b7) - feat: the `parla-frozen-namespace` check warns of a namespace read once from a Solid, Svelte or Vue `t`, which keeps the first locale

- [#211](https://github.com/parlajs/parla/pull/211) [`8453158`](https://github.com/parlajs/parla/commit/8453158cd2d45713f229edecd8b76269a19741a1) - feat: `usage` in the config reports unused messages as `unused-key`, and with `prune`, `parla build` leaves them out of the chunks
- Updated dependencies [[`8f0b6f0`](https://github.com/parlajs/parla/commit/8f0b6f0936f5cd9baca26af8935d6541a21a4699), [`21f105f`](https://github.com/parlajs/parla/commit/21f105f7d7207509b1e453d598c9262586640cb3), [`f969211`](https://github.com/parlajs/parla/commit/f969211bd8f9e9525ff0d745c47ba4ba1aabf854), [`70ee477`](https://github.com/parlajs/parla/commit/70ee477d4179820080f85c0bd448178d8f6db5bd), [`865923b`](https://github.com/parlajs/parla/commit/865923b202402162240ede27747a1147d6a854d4), [`3a5bca4`](https://github.com/parlajs/parla/commit/3a5bca4887a1e38df5fb4b53985500cfb98c619a), [`1082a02`](https://github.com/parlajs/parla/commit/1082a02e14e6ceafed9e6a83e7d6565e3fb8f6bc), [`371d47d`](https://github.com/parlajs/parla/commit/371d47dc8ef543a68bf45cf5226e3fdedd69e98b), [`131878a`](https://github.com/parlajs/parla/commit/131878aeac45d6b0f4cae624e68c9b1a397a4472), [`5260d36`](https://github.com/parlajs/parla/commit/5260d36aa6011aa0b627221c362f99121a8e51cc), [`a57acbc`](https://github.com/parlajs/parla/commit/a57acbc00b0600a779aabd25427428b21fa1c6b7), [`5b83075`](https://github.com/parlajs/parla/commit/5b83075a382fae1b12e2b522c35f2f582e1b2d0c), [`52221bb`](https://github.com/parlajs/parla/commit/52221bb5a7f76b413fedd7474e24e71f90625bc8), [`ee2f321`](https://github.com/parlajs/parla/commit/ee2f321b79458ce483a22c4a81cea7bc1bd3655c), [`8453158`](https://github.com/parlajs/parla/commit/8453158cd2d45713f229edecd8b76269a19741a1)]:
  - @parlajs/compiler@0.2.0

## 0.1.0

### Minor Changes

- [#46](https://github.com/parlajs/parla/pull/46) [`c2dde60`](https://github.com/parlajs/parla/commit/c2dde60ff01a77df078175c9974d6aa870e7a9c5) - feat: initial release

### Patch Changes

- Updated dependencies [[`c2dde60`](https://github.com/parlajs/parla/commit/c2dde60ff01a77df078175c9974d6aa870e7a9c5)]:
  - @parlajs/compiler@0.1.0
