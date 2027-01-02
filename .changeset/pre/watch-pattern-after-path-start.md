---
'@jest/core': patch
---

Use the pattern entered with `p` in watch mode after starting with `--findRelatedTests` or `--runTestsByPath`, instead of running the tests for those file paths again. The same applies to a watch plugin that passes `testPathPatterns` to `updateConfigAndRun` without `findRelatedTests` and `nonFlagArgs`. Pressing `i` to go through failing tests or snapshots now also runs one file at a time after such a start, and pressing `o` no longer keeps the file paths for later runs
