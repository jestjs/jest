---
'jest-mock': patch
---

Fix endless recursion when `jest-mock` is used outside of Jest and a spy on `WeakMap.prototype.set` is called after `mockClear()`
