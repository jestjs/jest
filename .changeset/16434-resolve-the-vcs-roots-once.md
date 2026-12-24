---
'@jest/core': patch
jest-changed-files: minor
_:
  pr: 16434
---

Resolve the VCS roots once per set of roots and reuse them across `--onlyChanged` runs, instead of shelling out to `git`, `hg` and `sl` on every run
