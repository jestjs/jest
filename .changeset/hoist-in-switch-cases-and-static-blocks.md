---
babel-plugin-jest-hoist: patch
---

Hoist calls such as `jest.mock` to the top of a `switch` case and of a class static block. The plugin left them in place there, and moved a variable that their factory uses out of the case or static block. A factory that uses a variable of another `case` is now rejected with "Invalid variable access". A statement without a block, such as `if (useMock) jest.mock('a')`, and a call that reads a value outside of its factory, such as `jest.mock(file)`, stay in place there, as before
