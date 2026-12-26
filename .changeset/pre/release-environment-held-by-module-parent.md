---
jest-runtime: patch
---

Stop `module.parent` from keeping a finished test environment in memory on Node 27 and newer. `module.parent` now also keeps its value after `jest.resetModules()`, as it does in Node when a module is removed from `require.cache`
