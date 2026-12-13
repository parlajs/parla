---
'@parlajs/format-icu': minor
---

fix!: ICU messages read as FormatJS reads them

- Quotes: `'#` only in a plural's case, `'>`, and a quote's `<`.
- `#` in a select or a style inside a plural is text; a style's, as in `{n, number, ::.0#}`, failed the build.
- U+200E, U+200F and U+0085 between arguments, types and cases, or ending a skeleton, are whitespace, where they failed the build.
- Any private-use text is taken.
- A syntax error quotes the message where it is.
- An unclosed quote fails the build, as does an empty style, as in `{n, number, }`. For `l'{n}`, write `l''{n}`.
