---
jest-environment-node: patch
_:
  pr: 16612
---

Release overwritten global values instead of keeping them until teardown, so repeatedly overwriting a global no longer grows the heap
