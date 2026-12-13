---
'@parlajs/compiler': patch
'@parlajs/x18n-plugin': patch
---

fix: the usage scan reads Svelte's keyed `each`, `await` and spread props; Vue's handler statements, unquoted values, dynamic arguments, `.prop`, code in slot and `v-for` patterns, directives with spaces around `=` or no space before them, and `v-bind()` in a `<style>`; a tag such as `<style-switcher>`; and expressions on an Astro `<script>` or `<style>` tag. Text such as `"<style>"` in a quote or an expression no longer hides the markup after it, nor does a self-closing `<style />`, and a namespace stays prunable past Svelte's typed `{#snippet}` and `{@const}`, Astro's `{/* note */}` and a Vue class such as `@[400px]:grid`. A namespace no source names, beside a glob that may load it, is no longer reported unused
