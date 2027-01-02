---
'@jest/core': patch
---

Store a plain copy of the error of a test file that failed to run, so `--runInBand` no longer keeps the test file's environment in memory for the rest of the run
