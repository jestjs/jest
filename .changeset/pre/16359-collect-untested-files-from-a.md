---
'@jest/reporters': patch
_:
  pr: 16359
---

Collect untested files from a project's own `collectCoverageFrom` when the global config does not set one, so `--coverage` reports untested files across tested projects in a multi-project run
