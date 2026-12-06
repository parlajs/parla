---
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

feat!: `t` is a plain object that follows the locale

Solid: `t().ns.key()` becomes `t.ns.key()`. Vue: `t.value.ns.key()` becomes `t.ns.key()`. Svelte: `const messages = useParla([ns]); const t = $derived(await messages.t)` becomes `const { t } = await useParla([ns])`.
