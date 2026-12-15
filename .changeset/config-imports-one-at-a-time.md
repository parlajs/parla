---
'@parlajs/compiler': patch
---

fix: `fromPattern` reads its own config's folder when two config loads overlap, as two rebuilds of the Vite plugin may
