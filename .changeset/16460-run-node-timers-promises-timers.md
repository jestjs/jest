---
'@jest/fake-timers': major
jest-runtime: major
_:
  pr: 16460
---

Run `node:timers/promises` timers on the fake clock while fake timers are installed, so `setTimeout`, `setImmediate`, `setInterval` and `scheduler.wait` from that module can be advanced with `jest.advanceTimersByTimeAsync()` and friends
