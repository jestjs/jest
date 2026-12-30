---
babel-plugin-jest-hoist: patch
---

A statement without a block that holds a hoisted call, such as `if (useMock) jest.mock('a')`, stays in place when it would throw at the top of its block: when it reads a `let`, a `const` or a class that the block declares below, or a property of a `var` that the block declares below
