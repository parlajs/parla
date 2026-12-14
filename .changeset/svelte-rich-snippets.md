---
'@parlajs/svelte': minor
---

feat!: a tag takes a snippet, which renders its children from a snippet

Pass the snippet itself, and render its children with `{@render}`. `createParla`'s `markup` takes snippets too.

```diff
+ import type { Snippet } from 'svelte';

- {#snippet link(children: Rich)}<a href="/terms"><Rich value={children} /></a>{/snippet}
- <Rich value={t.checkout.terms({ link: (children) => ({ snippet: link, children }) })} />
+ {#snippet link(children: Snippet)}<a href="/terms">{@render children()}</a>{/snippet}
+ <Rich value={t.checkout.terms({ link })} />
```
