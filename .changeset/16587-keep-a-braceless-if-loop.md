---
babel-plugin-jest-hoist: patch
_:
  pr: 16587
---

Keep a braceless `if`/`loop` body containing `jest.mock()` in place instead of hoisting the whole statement above declarations its condition depends on
