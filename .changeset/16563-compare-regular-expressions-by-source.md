---
'@jest/expect-utils': patch
_:
  pr: 16563
---

Compare regular expressions by source and flags in `subsetEquality`, so `expect({a: /foo/}).toMatchObject({a: /bar/})` no longer passes
