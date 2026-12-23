---
jest-runtime: patch
_:
  pr: 16490
---

Stop adding the `node` export condition to `require()` when the test environment declares its own `exportConditions()`, so `jest-environment-jsdom` resolves the `browser` entry of a package that lists `node` first ([#16476](https://github.com/jestjs/jest/issues/16476))
