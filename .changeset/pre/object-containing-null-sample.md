---
expect: patch
---

Report `You must provide an object to ObjectContaining, not 'null'.` for `expect.objectContaining(null)` and `expect.not.objectContaining(null)`, instead of `Cannot convert undefined or null to object`. As with any other non-object sample, this error is thrown whatever value is received; before, a received non-object such as `'x'` returned `false`.
