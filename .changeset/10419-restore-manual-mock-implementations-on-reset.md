---
jest-mock: patch
jest-runtime: patch
---

Restore the implementations of mocks loaded from a manual CommonJS `__mocks__` module when `jest.resetAllMocks()` runs, including under the `resetMocks` config, while regular mocks keep their existing reset behavior and an individual `.mockReset()` call still opts a mock out of restoration.
