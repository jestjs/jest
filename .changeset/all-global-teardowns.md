---
'@jest/core': minor
jest: minor
jest-cli: patch
---

Run every `globalTeardown`, even if another one or a reporter throws. Jest prints an error before the next teardown runs, and a teardown that calls `process.exit(0)` no longer hides it. The new `isPrintedError(error)` tells callers of `runCLI` whether Jest already printed the error it rejected with
