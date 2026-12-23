---
jest-each: patch
_:
  pr: 16559
---

Keep a `%` placeholder inside a printed param value (such as `%d` in `{format: '%d/%m'}`) out of the title interpolation, so it is no longer filled with the next value of the row
