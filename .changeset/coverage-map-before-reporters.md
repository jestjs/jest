---
'@jest/core': major
'@jest/reporters': major
_:
  pr: 16431
---

Make the completed `coverageMap` available before calling reporters' `onRunComplete`, without changing reporter output order
