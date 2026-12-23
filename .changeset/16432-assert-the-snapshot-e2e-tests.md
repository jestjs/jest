---
jest-snapshot: patch
_:
  pr: 16432
---

Assert the snapshot e2e tests' obsolete- and removed-snapshot guards against the `Snapshots:` summary line, replacing four checks that could not fail: three matched a message Jest stopped printing in 23.0.0, and one read `stdout`, where a reporter never writes
