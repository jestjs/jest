---
babel-plugin-jest-hoist: patch
---

Leave a statement without a block, such as `if (useMock) jest.mock('a')`, in place when it would always throw at the top of its block. That is when its condition, or the head of a loop, always reads a `let`, a `const` or a class that the same block declares. It is also when it always reads a property of a `var` that the block declares, calls it, or loops over it with `for...of`. An `import` or an `enum` that is compiled to a `var` counts as one. The statement is still hoisted in every other case, such as `if (process.env.MOCK || useMock) jest.mock('a')`
