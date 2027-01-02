---
'@jest/core': minor
'@jest/reporters': minor
'@jest/schemas': minor
'@jest/test-result': minor
'@jest/types': minor
jest-cli: minor
jest-config: minor
jest-runner: minor
jest-runtime: minor
---

Add `--logImportDurations`, which lists the modules that took the longest to load. All modules are in `importDurations` in the `--json` output, and in `testResult.importDurations` for custom reporters
