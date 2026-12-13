---
'@parlajs/compiler': patch
'@parlajs/x18n-plugin': patch
---

fix: the usage scan reads more of Vue, Svelte and Astro templates

- Svelte: keyed `each`, `await`, spread props, typed `{#snippet}` and `{@const}`.
- Vue: handler statements, unquoted values, dynamic arguments, `.prop`, code in slot and `v-for` patterns, directives spaced around `=` or glued to a quote, classes such as `@[400px]:grid`, `v-bind()` in a `<style>`, and a comment `<!-->` or `<!--->` closes.
- Astro: expressions on a `<script>` or `<style>` tag, `{/* note */}`, and a frontmatter fence with blanks around it, or code beside it, where every key of what it names counts as read; a `{` in a quoted value or an `is:raw` body opens none.
- Vue and Svelte: a `<textarea>`'s expressions, and Vue's `<title>`'s, with no tag or comment inside.
- All three: a tag such as `<style-switcher>`, a self-closing `<style />`, and `"<style>"` in a quote or an expression.
- A namespace no source names, beside a glob that may load it, is no longer reported unused.
