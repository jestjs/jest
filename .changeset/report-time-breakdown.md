---
'@jest/reporters': minor
'@jest/test-result': minor
jest-circus: minor
jest-runner: minor
jest-runtime: minor
---

Show where the time of a test run goes: record in `perfStats` when the `setup` method of the test environment (`setupTestEnvironmentStart` and `setupTestEnvironmentEnd`), loading a test file (`loadTestFileStart` and `loadTestFileEnd`) and running its tests (`runTestsStart` and `runTestsEnd`) started and ended, and how long the transforms in these phases took, add a `timeBreakdown` to each test file in the `--json` output, and show the share of each phase in the summary of runs that take 5 seconds or more
