---
'@parlajs/format-icu': patch
---

fix: ICU quotes as FormatJS does (`'#` only in a plural's case, `'>`, a quote's `<`, an unclosed quote), reads `#` in a select inside a plural as text, takes any private-use text, and quotes the message where a syntax error is
