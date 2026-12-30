---
babel-plugin-jest-hoist: patch
---

Fix a crash when a `jest.mock` factory uses a variable that is declared together with other variables, and a crash on `if (condition) jest.mock('a'); else jest.unmock('a');`. A hoisted variable keeps its `export` and its comments
