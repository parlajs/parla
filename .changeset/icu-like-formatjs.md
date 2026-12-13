---
'@parlajs/format-icu': minor
---

fix!: ICU quotes as FormatJS does (`'#` only in a plural's case, `'>`, a quote's `<`), rejects an unclosed quote, reads `#` in a select or a style inside a plural as text (a style's, as in `{n, number, ::.0#}`, failed the build), takes any private-use text, and quotes the message where a syntax error is

A message with an unclosed quote, such as `l'{n}`, now fails the build: write `l''{n}`.
