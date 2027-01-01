---
'@jest/core': patch
---

When `--collectTests` matches no test files, run the configured `testResultsProcessor` with or without `--json`. With `--json`, write empty results with a valid `startTime` to stdout or `--outputFile`.
