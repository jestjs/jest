---
'@jest/core': patch
---

Report `testExecError` in band as from workers: `type` is always set, and a thrown string becomes an object with `message` and `stack`
