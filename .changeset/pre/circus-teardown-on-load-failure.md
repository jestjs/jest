---
jest-circus: patch
---

Remove the process error listeners and disable the test execution context when a test file or a `setupFilesAfterEnv` file throws while loading, so the file's environment can be garbage collected
