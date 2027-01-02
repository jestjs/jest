---
jest-runner: patch
---

Stop the run if a reporter throws in `onTestResult` while tests run in band, instead of reporting the error as a failure of the next test file
