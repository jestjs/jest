---
'@jest/core': patch
---

Pass the `context` of the project that the test file belongs to when calling `onTestCaseStart` and `onTestCaseResult` of a reporter. If several projects shared a runner, every test case got the context of the same project. This also fixes the live test count of the default reporter, which counted the tests of finished files in the other projects twice. The test cases of a file that is in two projects with the same runner still get the context of one of them
