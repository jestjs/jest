---
jest-util: patch
_:
  pr: 16550
---

Stop `globalsCleanup: 'soft'` from overflowing the stack on a write to a soft-deleted data property, and keep a write through a derived object on that object
