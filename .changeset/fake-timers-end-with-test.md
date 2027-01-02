---
'jest-circus': major
'@jest/fake-timers': minor
jest-runtime: patch
---

[**BREAKING**] Turn off fake timers at the end of the test that turned them on, so they don't leak into the next tests
