---
babel-plugin-jest-hoist: patch
---

Fix `jest.mock(name, factory)` with a module name that is not a string. The call was hoisted above the variable that holds the name and threw when the test file ran. A constant with a value that has no side effects is now hoisted with the call, and any other variable of the same scope fails with an error that names it. An object or array that the code between its declaration and the call uses is rejected too, since that code can fill it, and so is a module name that reads a value that the code above the call sets, such as `process.env.FILE`. A function that the module name calls gets the same check for the variables that it reads. An object that a method call above the call can fill, or that a function declaration writes to, is rejected as well. With targets that compile `async` functions and generators away, a variable in a module name inside such a function can be rejected where it worked before
