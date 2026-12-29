---
expect: major
---

**Breaking:** `expect.arrayContaining` now matches each expected item against a distinct received item, so duplicate expected items (including asymmetric matchers such as two `expect.any(Number)`, or two matchers that both match the same received item) require as many matching received items
