---
babel-plugin-jest-hoist: patch
---

Hoist calls such as `jest.mock` to the top of a `switch` case and of a class static block, where they stayed in place before. A factory that uses a variable that another `case` declares is rejected with "Invalid variable access", also when the factory is after the `switch`. A call that reads a value outside of its factory, such as `jest.mock(file, () => 1)`, stays in place there
