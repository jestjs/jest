---
'@jest/reporters': patch
_:
  pr: 16492
---

Fail when a `global` `coverageThreshold` is set but no files were covered, instead of passing silently ([#8562](https://github.com/jestjs/jest/issues/8562))
