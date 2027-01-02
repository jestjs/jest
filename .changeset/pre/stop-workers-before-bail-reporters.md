---
'@jest/core': patch
jest-runner: patch
---

Stop test workers before generating coverage with `--bail` and run reporters and global teardown only once
