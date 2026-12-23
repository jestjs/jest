---
jest-circus: minor
jest-jasmine2: minor
jest-resolve: patch
jest-runtime: minor
jest-snapshot: minor
_:
  pr: 12014
---

Add support for `snapshotResolver` and `snapshotSerializers` written in ESM, by loading both outside the test sandbox — no `--experimental-vm-modules` needed
