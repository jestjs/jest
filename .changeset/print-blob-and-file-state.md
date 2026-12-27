---
jest-diff: patch
jest-matcher-utils: patch
---

Print the `name`, `size` and `type` of `Blob` and `File` objects in failure messages, instead of `{}` in jsdom, and report a mock that only inherits the prototype as a mismatch instead of throwing a `TypeError` in Node
