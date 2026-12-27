---
'@jest/fake-timers': patch
---

Restore spies on fake timers in `jest.useRealTimers`, so that restoring them later doesn't bring the fake timers back
