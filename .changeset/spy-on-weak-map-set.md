---
'jest-mock': patch
---

Fix endless recursion when a spy on `WeakMap.prototype.set` is called after `mockClear()`
