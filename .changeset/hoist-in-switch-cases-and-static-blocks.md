---
babel-plugin-jest-hoist: patch
---

Hoist calls such as `jest.mock` to the top of a `switch` case and of a class static block. The plugin left them in place there
