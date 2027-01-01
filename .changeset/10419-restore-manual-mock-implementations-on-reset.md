---
jest-mock: major
jest-runtime: major
---

Restore the initial implementations of mock functions created when Jest evaluates a selected manual CommonJS mock, including permanent `whenCalledWith()` branches, when `jest.resetAllMocks()` runs or `resetMocks` is enabled. One-shot queues are still cleared.
