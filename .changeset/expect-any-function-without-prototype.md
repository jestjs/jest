---
expect: patch
---

Report "any() expects to be passed a constructor function" when `expect.any()` is given an arrow function, a method or another value that cannot be used with `instanceof`, instead of throwing the engine's bare `TypeError`
