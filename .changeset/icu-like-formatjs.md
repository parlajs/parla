---
'@parlajs/format-icu': patch
---

fix: ICU reads `#` in a select inside a plural as text, takes any private-use text, and quotes the message where a syntax error is
