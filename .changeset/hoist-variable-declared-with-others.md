---
babel-plugin-jest-hoist: patch
---

Fix a crash when a `jest.mock` factory uses a variable that is declared together with other variables, and a crash on `if (condition) jest.mock('a'); else jest.unmock('a');`. When the output keeps ES modules, an exported variable that a factory uses keeps its `export`, and a hoisted variable keeps its comments
