---
'@jest/expect-utils': patch
expect: patch
jest-snapshot: major
pretty-format: patch
---

Ignore the internal state that Node keeps in symbols of a `Blob` or `File`, so that files created at different times are equal, and print their name, size and type in snapshots
