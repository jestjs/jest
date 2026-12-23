---
expect: patch
_:
  pr: 16515
---

Search a copy of the regular expression in `toThrow`, `toMatch` and `stringMatching`, so a global or sticky pattern does not fail the next match or move the caller's `lastIndex`
