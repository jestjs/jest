---
babel-plugin-jest-hoist: patch
---

Hoist calls such as `jest.mock` to the top of a class static block, where they stayed in place before. A conditional statement that holds such calls is hoisted there as in any block. A call or a conditional statement in a static block that uses `this` or `super` outside of a mock factory is rejected with an error that names `jest.doMock`. Such a call, for example `jest.mock(this.file, () => 1)`, stayed in place and worked before. A constant that a mock factory uses now stays in its `switch` case, where it moved above the `switch` before and could clash with a variable of the same name. A factory that uses a variable that another `case` declares is rejected with "Invalid variable access", also when the factory is after the `switch`. A constant below the `switch` that reads a variable of a `case` is rejected with an error that names the variable
