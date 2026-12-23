---
expect: patch
_:
  pr: 16512
---

Include `iterableEquality` in `ArrayContaining`, `ArrayOf`, and `ObjectContaining` so that `Set`, `Map`, and other iterables inside these matchers are compared by content, not by reference
