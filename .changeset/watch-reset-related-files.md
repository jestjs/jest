---
'@jest/core': patch
'@jest/reporters': patch
---

Run all tests when pressing `a` in watch mode, also if Jest started with `--findRelatedTests` or `--runTestsByPath`, or if a watch plugin set `findRelatedTests`. After `a` or `c`, a pattern entered with `p` is no longer ignored in favor of those file paths
