---
jest-runtime: patch
_:
  pr: 16540
---

Share pending ESM mock factories across concurrent imports, keep completion in the original reset or isolation scope, reuse fulfilled async mocks for synchronous loading, and do not call an async factory a second time when it rejects right away
