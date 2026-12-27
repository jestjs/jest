---
jest-environment-node: patch
---

Keep the methods of built-ins such as `Date` when a test file replaces them and puts them back, as fake timers do. `globalsCleanup` deleted them, so code still running after its test file failed with `Date.now is not a function`
