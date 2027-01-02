---
'@jest/console': patch
_:
  pr: 16645
---

Pass the label of `console.timeLog` to `util.format` as an argument, so a label such as `step %d` is no longer read as a format string that consumes the logged data
