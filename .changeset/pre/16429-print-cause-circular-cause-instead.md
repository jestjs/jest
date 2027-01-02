---
jest-snapshot: patch
_:
  pr: 16429
---

Print `Cause: [Circular cause]` instead of looping forever when the error passed to `toThrowErrorMatchingSnapshot` or `toThrowErrorMatchingInlineSnapshot` has a cyclic `cause` chain
