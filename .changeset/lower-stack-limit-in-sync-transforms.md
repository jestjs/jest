---
'@jest/transform': patch
---

Limit stack traces to 10 frames while a synchronous transformer runs, instead of the 100 a test run uses. Babel reads a stack for every template it builds, so this speeds up transforms that are not cached
