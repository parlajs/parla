---
'@parlajs/compiler': patch
---

perf: a rebuild in watch mode takes 15% less time, as `Intl` is asked about a locale's digits once
