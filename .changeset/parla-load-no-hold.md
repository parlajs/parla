---
'@parlajs/react': patch
---

fix: `<ParlaLoad>` shows its children as soon as they load

It suspended, and React holds what a `<Suspense>` reveals until its fallback has shown for 300 ms. A reset error boundary also loads again at once.
