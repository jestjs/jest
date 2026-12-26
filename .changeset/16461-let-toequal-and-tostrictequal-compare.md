---
'@jest/expect-utils': patch
expect: patch
_:
  pr: 16461
---

Let `toEqual` and `toStrictEqual` compare only the properties an object declares via `SERIALIZABLE_PROPERTIES`, matching what the diff printer already does
