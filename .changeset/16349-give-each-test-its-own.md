---
'@jest/snapshot-utils': major
expect: minor
jest-circus: major
jest-jasmine2: major
jest-snapshot: major
_:
  pr: 16349
---

Give each test its own snapshot names, so tests with the same full name no longer take each other's snapshots under `--randomize` or `test.concurrent`. The second and later tests with the same name now write `name 2.1` instead of continuing the numbering of the first one. After you upgrade, record those snapshots again with `--updateSnapshot`
