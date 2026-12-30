---
babel-plugin-jest-hoist: patch
---

Fix a crash when a `jest.mock` factory uses a variable that is declared together with other variables. A hoisted variable keeps its comments, and its `export` when the output keeps ES modules
