---
'@parlajs/x18n-plugin': minor
---

feat!: x18n reports unused messages but deletes none

List each `parla.config.ts` in x18n's `usage.include`: its scan keeps the messages, and `parla-config-unscanned` errs where it is left out.
