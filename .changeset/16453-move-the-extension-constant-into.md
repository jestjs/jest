---
'@jest/snapshot-utils': patch
jest-runtime: patch
jest-snapshot: patch
_:
  pr: 16453
---

Move the `EXTENSION` constant into the dependency-free `@jest/snapshot-utils` package so `jest-runtime` no longer pulls in the babel-heavy `jest-snapshot` bundle just to build the haste map's `extensions` list
