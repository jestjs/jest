---
expect: patch
jest-snapshot: patch
_:
  pr: 16624
---

Propagate the invoked matcher name on `MatcherContext.matcherName` so custom snapshot matchers display their own name instead of hardcoded defaults
