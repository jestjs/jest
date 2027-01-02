---
expect: patch
---

Avoid converting thrown values and promise rejections to strings unless `toThrow` needs to match text. Values without a string representation now fail string and regular expression matches without throwing a conversion error.
