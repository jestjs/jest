---
'@jest/transform': patch
---

Limit stack traces to 10 frames while a synchronous transformer runs, instead of the 100 a test run uses. Babel reads a stack for every file, so this speeds up transforms that are not cached. An error from the transformer still shows the file that imports the failing module
