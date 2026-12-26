---
'@jest/reporters': minor
'@jest/test-result': minor
'@jest/types': minor
jest-runner: minor
jest-util: minor
---

Add a `warn` test status, which custom runners can use to report problems that should not fail the run. Jest prints the messages of these tests like those of failing tests, counts them in `numWarnTests` and still exits with code 0
