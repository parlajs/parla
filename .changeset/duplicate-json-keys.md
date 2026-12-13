---
'@parlajs/compiler': patch
---

fix: a key written twice in one JSON object is a `key-conflict` error, where `JSON.parse` kept the last silently
