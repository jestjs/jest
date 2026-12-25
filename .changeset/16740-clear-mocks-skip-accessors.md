---
jest-mock: patch
_:
  pr: 16740
---

Skip accessor properties in `ModuleMocker.clearMocksOnScope` so lazy `globalThis` getters are not invoked during teardown
