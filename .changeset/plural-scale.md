---
'@parlajs/compiler': patch
---

fix: a plural selects by the number `scale` writes

`{$n :number scale=100}` with `n: 0.01` wrote "1 points". Run `parla build` again.
