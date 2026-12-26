---
jest-util: patch
---

Make `deepCyclicCopy` about four times faster on plain objects, and capture the stack of an `ErrorWithStack` once instead of twice. Both run for every test, so files with many tests finish sooner
