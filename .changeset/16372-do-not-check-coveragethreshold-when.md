---
'@jest/reporters': patch
_:
  pr: 16372
---

Do not check `coverageThreshold` when the run is one shard of several, since a shard only covers the test files it ran
