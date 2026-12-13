---
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

feat!: a switch loads only what is on screen, which `useParla` and `<ParlaLoad>` retain while shown

Code outside a framework that shows namespaces a component shows too calls `parla.retain([…])`, and
the function it returns once it stops: its release ends what a `load` that finished before it kept.
