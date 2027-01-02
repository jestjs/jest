---
jest-environment-node: patch
_:
  pr: 16504
---

Keep native `Temporal` constructors in the sandbox realm so `Date.prototype.toTemporalInstant()` returns instances of the sandbox's `Temporal.Instant`
