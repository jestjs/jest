---
jest-runner: patch
_:
  pr: 16425
---

Honor the `@jest-environment` and `@jest-environment-options` pragmas when they are not in the first comment of a test file, so a pragma placed after a license header or a line comment is no longer silently ignored
