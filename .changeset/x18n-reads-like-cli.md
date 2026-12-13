---
'@parlajs/x18n-plugin': patch
---

fix: x18n reads `t.ns.key.bind(…)` as `key`, reads `.cjs`, `.cts` and other files as `parla check --unused` does, and its check finishes past a file nested too deeply to scan
