---
'@jest/core': patch
---

Run a test with special characters in its name or in the path of its file, such as `adds (1)` or `[id].test.js`, when going through failing tests or snapshots with `i` in watch mode. Such a test did not run, and the interactive mode counted it as done
