---
'@parlajs/core': minor
---

feat: `at(group, key)` reads the message under a key from data

`at(t.orders.status, code)?.() ?? code`: `undefined` when the catalog has none, and one `at` per level for a path. It replaces the `hasKey` the docs had apps write.
