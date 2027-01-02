---
jest-config: patch
---

Use the default patterns when `testMatch` is `null` and `testRegex` is not set, instead of crashing with a `TypeError`
