---
jest-config: patch
---

Treat `<rootDir>` as a literal path in ignore patterns and `unmockedModulePathPatterns` so directory names such as `app (copy)` and `c++` no longer change or invalidate the regular expression
