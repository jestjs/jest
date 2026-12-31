---
'@jest/core': patch
jest-cli: patch
---

Run every `globalTeardown`, even if another one or a reporter throws, and only once if several test files fail with `--bail`. Jest prints all the errors, with their stacks
