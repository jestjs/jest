---
jest-diff: patch
_:
  pr: 16418
---

Print the diff for a `Set` or `Map` that contains a symbol, instead of failing the assertion with `TypeError: Cannot convert a Symbol value to a string`
