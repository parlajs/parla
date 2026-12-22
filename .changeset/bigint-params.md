---
'@parlajs/compiler': patch
---

fix: a number param takes a `bigint`, which the runtime already formats

A custom `'number'` function may get one too: `Number(value)` where `Intl` takes numbers only. Run `parla build` again.
