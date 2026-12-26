---
jest-circus: patch
---

Run files with many tests faster: keep the `jest-circus` state in a module variable instead of reading it from the global object for every event, and stop collecting every test and hook under a `describe` block into arrays when the block finishes
