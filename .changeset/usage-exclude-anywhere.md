---
'@parlajs/compiler': patch
---

fix: `usage.exclude` skips `node_modules`, and a glob led by `**`, wherever `include` reaches, as in `../shared`
