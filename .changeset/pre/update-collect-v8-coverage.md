---
'@jest/reporters': patch
'@jest/test-result': patch
jest-runtime: patch
---

Update `collect-v8-coverage` to 1.0.4, so a worker no longer keeps the compiled code of every finished test file when `coverageProvider` is `v8`
