---
'@jest/snapshot-utils': patch
jest-runtime: patch
jest-snapshot: patch
_:
  pr: 16453
---

Move the `EXTENSION` constant into `@jest/snapshot-utils`, so `jest-runtime` no longer depends on `jest-snapshot`
