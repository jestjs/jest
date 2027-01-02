---
'@jest/reporters': minor
'@jest/test-result': minor
jest-circus: minor
jest-runner: minor
jest-runtime: minor
---

Show where the time went in the summary of runs that take 5 seconds or more, and add the `timeBreakdown` of each test file to the `--json` output. Custom reporters can use `getTimeBreakdown` from `@jest/test-result`, and `perfStats` has new fields for the test environment itself and its `setup` method, `snapshotSerializers`, loading the test file, running its tests, and transforms
