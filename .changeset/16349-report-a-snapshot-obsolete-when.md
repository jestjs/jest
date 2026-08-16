---
'@jest/types': patch
jest-circus: patch
jest-jasmine2: patch
jest-snapshot: patch
_:
  pr: 16349
---

Report a snapshot obsolete when the test that took it is gone, even where a skipped or failed test shares its full name — `AssertionResult` carries the new `nameOccurrence` so the two are told apart
