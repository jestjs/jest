---
jest-circus: none
_:
  pr: 16533
---

Use nullish coalescing (`??`) instead of logical OR (`||`) when applying `testTimeout` from project configuration so `0` is preserved
