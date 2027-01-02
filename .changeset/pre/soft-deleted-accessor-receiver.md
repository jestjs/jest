---
jest-util: patch
---

Call the getters and setters of soft-deleted properties with the right `this`, so `globalsCleanup: 'soft'` no longer breaks accessors that read or write other properties of their object
