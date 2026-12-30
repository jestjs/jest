---
babel-plugin-jest-hoist: patch
---

Hoist calls such as `jest.mock` to the top of a `switch` case and of a class static block, where they stayed in place before. A factory that uses a variable of another `case` is rejected with "Invalid variable access". A call that reads a value outside of its factory, such as `jest.mock(file, () => 1)`, stays in place there
