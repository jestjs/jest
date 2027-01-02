---
'@jest/core': patch
'@jest/test-result': minor
jest-runner: minor
---

Pass the `context` of the project that the test file belongs to when calling `onTestCaseStart` and `onTestCaseResult` of a reporter. If several projects shared a runner, every test case got the context of the same project. This also fixes the live test count of the default reporter, which counted the tests of finished files in the other projects twice. The `test-case-start` and `test-case-result` events of a runner can have the `Test` as an optional third element, and `jest-runner` adds it. If a custom runner leaves it out, the test cases of a file that is in two projects with that runner get the context of one of them
