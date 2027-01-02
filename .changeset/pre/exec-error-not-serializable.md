---
'@jest/core': patch
---

Call `onRunComplete` of the reporters and keep the original error if a test runner throws a circular object or a `BigInt`. Jest failed with a `TypeError` from `JSON.stringify` before. If a runner throws a symbol or a function, `runExecError` now has a message
