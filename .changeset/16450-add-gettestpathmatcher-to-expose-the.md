---
'@jest/core': patch
jest-config: minor
_:
  pr: 16450
---

Add `getTestPathMatcher()` to expose the rules that decide whether a path is a test file of a project, so third-party tools can resolve project ownership from a normalized project config alone
