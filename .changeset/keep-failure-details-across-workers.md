---
'@jest/test-result': patch
'@jest/types': patch
'@jest/core': patch
jest-circus: patch
jest-jasmine2: patch
jest-runner: patch
---

Pass `failureDetails` to reporters without loss. Errors keep their `message`, `stack`, `cause` and own properties when tests run in workers, and values such as `Map`, `Date` and `NaN` no longer turn into `{}` or `null`. Functions and symbols are always passed as strings
