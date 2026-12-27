---
'@parlajs/compiler': minor
'x18n-plugin-parla': minor
---

feat: a namespace that `useParla` lists and never reads warns

As `unused-namespace` in `parla check --unused`, and as `parla-unused-namespace` in x18n.

A hook's result read through a member other than `.t`, as one of your own may return `t` itself, now counts its namespaces as read whole, so none of their messages is reported unused.
