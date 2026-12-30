---
babel-plugin-jest-hoist: major
---

A hoisted call such as `jest.mock` in a conditional statement, like `if (process.env.CI) jest.mock('a')`, now behaves the same with and without a block: the whole statement moves to the top of its block. When the statement cannot move, because it uses a variable that the same block declares or because it holds other code, the plugin throws an error that names `jest.doMock`. Before, the result depended on the braces, and a statement without a block could throw at run time or crash the plugin
