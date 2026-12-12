---
'@parlajs/compiler': patch
'@parlajs/x18n-plugin': patch
---

fix: the usage scan reads Vue's directives with spaces around `=` or no space before them, a tag such as `<style-switcher>`, and expressions on an Astro `<script>` or `<style>` tag; a namespace no source names, beside a glob that may load it, is no longer reported unused
