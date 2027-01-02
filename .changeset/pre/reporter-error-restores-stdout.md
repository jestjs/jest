---
'@jest/core': patch
---

Restore `process.stdout` and `process.stderr` and stop the status timer of the default reporter when another reporter throws. `runCLI` no longer keeps the process alive after such an error
