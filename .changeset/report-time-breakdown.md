---
'@jest/reporters': minor
'@jest/test-result': minor
jest-circus: minor
jest-runner: minor
---

Show where the time of a test run goes: record when loading a test file finished in `perfStats.loadTestFileEnd`, when its tests finished in `perfStats.runTestsEnd`, and the `setup` method of the test environment in `perfStats.setupTestEnvironmentStart` and `perfStats.setupTestEnvironmentEnd`, add a `timeBreakdown` to each test file in the `--json` output, and show the share of each phase in the summary of runs that take 5 seconds or more
