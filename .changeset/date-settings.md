---
'@parlajs/compiler': patch
---

fix: `:time` and `:date` keep the `numberingSystem` and `hourCycle` of the variable they format

`.input {$d :datetime hourCycle=h23} {{{$d :time}}}` dropped them. Run `parla build` again.
