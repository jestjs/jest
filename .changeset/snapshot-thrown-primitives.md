---
jest-snapshot: patch
---

`toThrowErrorMatchingSnapshot` and `toThrowErrorMatchingInlineSnapshot` accept a thrown string or other primitive instead of failing with a `TypeError`, or with "did not throw" for `undefined`
