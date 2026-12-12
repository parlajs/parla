---
'@parlajs/core': patch
'@parlajs/react': patch
---

fix: a failed load is tried again at the next call, not a second later, and no timer delays Node's exit
