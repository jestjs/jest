---
expect: patch
jest-environment-node: patch
---

Clean up objects that a test file creates and puts on `globalThis`. `globalsCleanup` skipped plain objects, arrays, class instances and functions, so `'on'` did not release their memory and `'soft'` did not warn about them. `'soft'` still does not warn about arrays. With `'on'`, an assertion that finishes after its test file ended now fails with an error that points at it
