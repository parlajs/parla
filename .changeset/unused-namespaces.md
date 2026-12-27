---
'@parlajs/compiler': minor
'x18n-plugin-parla': minor
---

feat: a namespace that `useParla` lists and never reads warns

As `unused-namespace` in `parla check --unused`, and as `parla-unused-namespace` in x18n.

A hook in `usage.callees` that returns anything but `{ t }` now counts its namespaces as read whole, so none of their messages is reported unused.
