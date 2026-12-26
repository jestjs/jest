---
'@jest/core': patch
'@jest/types': patch
---

Add `cause` and `errors` to `testExecError`, and set its `type` to `'Error'` also when tests run in band
