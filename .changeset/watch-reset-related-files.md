---
'@jest/core': patch
'@jest/reporters': patch
---

Run all tests when pressing `a` in watch mode after a watch plugin set `findRelatedTests` or `nonFlagArgs`, or when Jest started with `--findRelatedTests` or `--runTestsByPath`. `a` and `c` now clear these file paths together with the test name and path patterns
