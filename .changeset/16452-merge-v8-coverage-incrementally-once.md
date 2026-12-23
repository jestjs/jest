---
'@jest/reporters': patch
_:
  pr: 16452
---

Merge V8 coverage incrementally once 10,000 unmerged script coverages are pending, bounding main-process memory on large codebases with `--coverageProvider=v8`
