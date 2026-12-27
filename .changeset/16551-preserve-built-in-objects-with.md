---
jest-matcher-utils: patch
_:
  pr: 16551
---

Print the difference when a failing assertion compares objects such as `ArrayBuffer`, `DataView` or generators, instead of throwing a `TypeError`
