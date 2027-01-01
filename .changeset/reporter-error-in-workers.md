---
jest-runner: patch
---

Fail the run if a reporter throws in `onTestResult` while tests run in workers, instead of dropping the error and the remaining test files
