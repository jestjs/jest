---
jest-runtime: patch
---

Share the `jest` object's methods that do not depend on the module between all modules of a test file, which saves about 1.2 KB of memory per loaded CommonJS module
