---
jest-environment-node: patch
---

Clean up objects that a test file creates and puts on `globalThis`. `globalsCleanup` skipped plain objects, arrays, class instances and functions, so `'on'` did not release their memory and `'soft'` did not warn about them
