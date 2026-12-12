---
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

feat!: a switch loads only what is on screen, which `useParla` and `<ParlaLoad>` retain while shown

Code outside a framework that shows messages across switches calls `parla.retain([…])`, and the
function it returns once nothing shows them.
