---
'@jest/core': major
---

Return the results from `scheduleTests` of `createTestScheduler` when `bail` stops the run, with `wasInterrupted: true`, or reject if the `onRunComplete` of a reporter throws. It no longer runs `globalTeardown` or exits the process, so a caller that needs either has to do it. `runCLI` and `jest` still do both. If the `onRunComplete` of a reporter throws after a bail, `runCLI` rejects after `globalTeardown`, and `jest` exits with code 1 instead of `testFailureExitCode`. Outside watch mode, the start, result and failure callbacks of a custom runner without `supportsEventEmitters` now reject once a run has bailed
