---
'@jest/snapshot-utils': major
jest-snapshot: major
_:
  pr: 16349
---

Join a snapshot hint to the test name as `name › hint` instead of `name: hint`, so a colon in a test title is no longer read as the start of a hint, and a snapshot of a deleted test is reported obsolete. A `›` in a test title is now escaped, and a hint used outside a test is now part of the snapshot name. After you upgrade, record those snapshots again with `--updateSnapshot`
