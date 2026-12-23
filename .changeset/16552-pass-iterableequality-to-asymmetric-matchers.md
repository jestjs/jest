---
expect: patch
_:
  pr: 16552
---

Pass `iterableEquality` to asymmetric matchers (`objectContaining`, `arrayContaining`, `arrayOf`) so `Set`s, `Map`s, and iterables have their contents compared
