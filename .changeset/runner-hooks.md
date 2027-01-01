---
'@jest/test-result': minor
jest-runner: minor
---

Add three optional hooks for runners: `options` on `Test` for one file, `runOptions` on `TestRunnerContext` for one run, and `operations` on a runner for what it can do besides `runTests`. `jest-runner` supports `testNamePattern` in the `options` of a test, which replaces the global pattern for that file
