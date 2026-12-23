---
'@jest/expect-utils': patch
_:
  pr: 16547
---

Fix `iterableEquality` so each Set value or Map entry can only match once, so `toEqual` no longer passes when one side holds deep-equal duplicates that the other side cannot match
