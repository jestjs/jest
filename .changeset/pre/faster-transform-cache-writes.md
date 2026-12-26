---
'@jest/transform': patch
---

Write transform cache files with fewer file system calls, which makes runs without a cache faster, and drop the `write-file-atomic` dependency
