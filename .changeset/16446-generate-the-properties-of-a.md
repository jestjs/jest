---
jest-mock: patch
_:
  pr: 16446
---

Generate the properties of a mocked instance on the instances created from that mock's `constructor`, so `new (jest.createMockFromModule('path/to/instance').constructor)()` has the same shape as the instance that was mocked, instead of only the methods that live on its prototype chain
