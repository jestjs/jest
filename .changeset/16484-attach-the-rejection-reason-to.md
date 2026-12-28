---
expect: major
_:
  pr: 16484
---

Attach the rejection reason to the error `.resolves` throws for a rejected promise, and the fulfilled value to the error `.rejects` throws for a fulfilled promise, as its `cause` when the value is an error, so the failure report prints its stack trace
