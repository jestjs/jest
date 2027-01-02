---
babel-plugin-jest-hoist: patch
---

Fix `ReferenceError: require is not defined` when a hoisted call, such as `jest.mock`, is in an ES module. The plugin now imports `jest` from `@jest/globals` when the output keeps ES modules
