---
'@jest/expect-utils': patch
---

Ignore extra non-index properties of arrays in `toMatchObject` and in snapshot property matchers, so that `expect({a: 'ab'.match(/a/)}).toMatchObject({a: ['a']})` passes. A `.not.toMatchObject` assertion that passed only because of such a property now fails
