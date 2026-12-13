---
'@parlajs/compiler': patch
---

perf: a select's params per branch are found in time linear in its keys, where 10,000 keys took 2 s
