---
jest-circus: major
---

Once a `beforeAll` hook fails, stop running the `beforeAll` hooks after it, the `beforeAll` and `afterAll` hooks of nested blocks, and the `afterEach` hooks of the tests it applies to. Blocks that retry with `jest.retryTimes(n, {entireDescribe: true})`, and the blocks inside them, still run all of their own `beforeAll` hooks
