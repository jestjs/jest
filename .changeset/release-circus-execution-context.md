---
jest-circus: patch
---

Release the current test and hook on teardown, so that a socket or timer left open by a test no longer keeps the whole test file in memory
