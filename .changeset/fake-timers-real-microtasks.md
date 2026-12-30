---
'@jest/fake-timers': major
'@jest/schemas': patch
'@jest/types': patch
---

Do not fake `process.nextTick` and `queueMicrotask` unless `toFake` lists them
