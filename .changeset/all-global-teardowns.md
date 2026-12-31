---
'@jest/core': patch
jest-cli: patch
---

Run every `globalTeardown`, even if another one or a reporter throws. Jest prints each error when it happens, and a teardown that calls `process.exit(0)` no longer hides one
