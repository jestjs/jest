---
'@jest/transform': patch
_:
  pr: 16535
---

Treat `EPERM` as a cache miss on Windows during cache read to tolerate concurrent worker file renames
