---
'@parlajs/compiler': minor
'@parlajs/x18n-plugin': minor
---

feat!: generated types import `Markup` from the runtime, so a tag's param follows the adapter

Upgrade `@parlajs/core` with the compiler, then run `parla build`: generated namespaces need the new core.

```diff
- type Markup<Node> = (children: Node) => Node;
+ import type { Markup } from '@parlajs/core';
```
