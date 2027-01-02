---
jest-resolve: patch
_:
  pr: 16493
---

Include Node's global folders at the end of `require.resolve.paths()` again; they had been missing since 30.5.0
