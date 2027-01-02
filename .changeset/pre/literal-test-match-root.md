---
jest-config: patch
---

Treat `<rootDir>` as a literal path in `testMatch` so Jest finds tests in directories with square brackets and in Windows paths containing folders such as `.work` or `(app)`
