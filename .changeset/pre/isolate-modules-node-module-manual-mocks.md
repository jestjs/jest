---
jest-runtime: patch
---

Inside `jest.isolateModules` and `jest.isolateModulesAsync`, reuse the manual mock of a node module that was already loaded outside the block, as for mocks registered with `jest.mock()`, instead of evaluating the mock file again. This covers manual mocks that are ES modules (`__mocks__/pkg.mjs`) required on Node 24.9+
