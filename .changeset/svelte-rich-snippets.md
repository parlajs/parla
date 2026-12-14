---
'@parlajs/svelte': minor
---

feat!: a tag takes a snippet, which renders its children from a snippet

Pass the snippet itself, `t.checkout.terms({ link })`, declared as
`{#snippet link(children: Snippet)}<a href="/terms">{@render children()}</a>{/snippet}`. `createParla`'s
`markup` takes snippets too.
