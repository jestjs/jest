---
jest-each: major
---

Use the longest matching column name in `test.each` and `describe.each` titles before reading nested properties. A row with a `'user.name'` key now shows its value for `$user.name` instead of the whole row or a nested `user.name`. Update snapshots stored under affected titles.
