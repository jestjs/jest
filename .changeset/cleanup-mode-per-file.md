---
jest-environment-node: patch
jest-util: minor
---

Use each test file's own `globalsCleanup` mode instead of the mode of the first file that ran in the same process
