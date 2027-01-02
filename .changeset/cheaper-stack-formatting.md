---
'@jest/source-map': patch
---

Format a stack trace without copying every frame. For a file that Jest did not transform, read the file and its source map once per worker instead of once per test file
