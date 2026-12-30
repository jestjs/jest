---
babel-plugin-jest-hoist: patch
---

Fix mock factories that use `jest` imported from `@jest/globals`. With CommonJS output the factory could run before `@jest/globals` was loaded and throw, and the plugin rejected the factory when the `jest.mock` call was inside a function. A factory can now also use `jest` through a namespace import, and the other exports of `@jest/globals` such as `expect`, whatever the order of the imports
