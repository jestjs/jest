---
jest-runtime: patch
---

Keep `jest.isolateModules()` and `jest.isolateModulesAsync()` active after `jest.resetModules()` so new modules and mocks stay isolated
