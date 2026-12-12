---
'@parlajs/compiler': patch
'@parlajs/x18n-plugin': patch
---

fix: the usage scan reads Svelte's keyed `each`, `await` and spread props, and Vue's handler statements, unquoted values, dynamic arguments, `.prop`, and code in slot and `v-for` patterns
