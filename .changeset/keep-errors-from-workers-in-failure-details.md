---
jest-runner: patch
'@jest/test-result': patch
---

Keep the `message`, `stack`, `cause`, `errors` and own properties of the errors in `failureDetails` when tests run in workers
