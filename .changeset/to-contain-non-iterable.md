---
expect: patch
---

Report a matcher error when the value passed to `expect` is not iterable in `toContain` and `toContainEqual`, instead of `TypeError: received is not iterable`
