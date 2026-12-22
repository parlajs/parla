---
'@parlajs/core': minor
---

feat!: `at` is now `lookup`

`lookup(t.orders.status, code)?.() ?? code`: the name says the key may not be there. Only the name changes.
