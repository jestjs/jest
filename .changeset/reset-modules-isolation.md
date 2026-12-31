---
jest-runtime: patch
---

Keep modules and mocks isolated when `jest.resetModules()` runs inside `jest.isolateModules()` or `jest.isolateModulesAsync()`. A reset in `beforeEach` still clears an unfinished isolation after a timeout
