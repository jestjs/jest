---
jest-runtime: patch
---

Release `module.children` when a test file is torn down, so that one module that is still reachable afterwards no longer keeps every module the file loaded in memory
