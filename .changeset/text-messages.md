---
'@parlajs/compiler': patch
---

perf: a chunk's text messages share one function, and a group past 127 keys is one literal: less heap, and a faster first load
