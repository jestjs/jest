---
jest-circus: patch
jest-jasmine2: patch
jest-runner: patch
---

Pass functions and symbols in `failureDetails` as strings, such as `[Function foo]`, also when tests run in band. Reporters receive the same values in band and from workers
