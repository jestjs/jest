---
jest-util: patch
---

Skip values whose properties are all protected during globals cleanup, so a large array on `globalThis` no longer makes the teardown of a test file take quadratic time. With `'on'`, delete all elements of an array at once. With `'soft'`, leave arrays as they are, without a warning
