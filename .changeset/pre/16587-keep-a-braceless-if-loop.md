---
babel-plugin-jest-hoist: major
---

A hoisted call such as `jest.mock` in a conditional statement now behaves the same with and without a block. This covers `if` with its `else` branches, loops and `switch`, for example `if (process.env.CI) jest.mock('a')`. The whole statement moves to the top of its block. When the statement cannot move, the plugin throws an error that names `jest.doMock`. That is when it uses a variable that the same block declares, or a value that the code above it sets. A statement that holds other code than hoisted calls stays in place, and a call in it moves to the top of its own block. The plugin throws when that block holds nothing else, as in `if (process.env.CI) jest.mock('a'); else setup();`, when the call is in a `case` of a `switch` next to other code, and when the call uses a variable of that block outside its factory. Before, the result depended on the braces, and a statement without a block could throw at run time or crash the plugin
