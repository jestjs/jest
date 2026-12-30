---
'@jest/expect-utils': patch
---

Fix a stack overflow when comparing nested circular iterables, such as a Set containing a Map that references itself.
