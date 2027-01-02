---
jest-util: patch
_:
  pr: 16610
---

Give each test file's `process` its own `exitCode`, so a test setting `process.exitCode` no longer changes Jest's exit code when tests run in band on Node 20+
