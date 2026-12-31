---
jest-runtime: patch
_:
  pr: 16540
---

Share pending ESM mock factories across concurrent imports, keep completion in the original reset or isolation scope, reuse fulfilled async mocks for synchronous loading, and avoid reinvoking immediately rejecting factories during async fallback.
