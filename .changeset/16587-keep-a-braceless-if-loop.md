---
babel-plugin-jest-hoist: patch
---

Keep a braceless `if`/`loop` body containing `jest.mock()` in place instead of hoisting the whole statement above declarations its condition depends on
