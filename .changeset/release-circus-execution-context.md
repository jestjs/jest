---
jest-circus: patch
---

Fix a memory leak where a socket or timer left open by a test kept the whole test file in memory
