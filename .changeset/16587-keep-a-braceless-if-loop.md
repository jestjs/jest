---
babel-plugin-jest-hoist: patch
---

Fix a statement without a block that holds a call such as `jest.mock`, like `if (useMock) jest.mock('a')`. The statement moves to the top of its block. When it reads a variable that is declared below that point, the plugin now throws an error that says so, where the code used to fail at run time. `if (condition) jest.mock('a'); else jest.unmock('a');` no longer crashes the plugin
