---
'@jest/expect-utils': patch
---

Compare boxed primitives such as `new Number(1)` and `new String('ab')` by value in `toMatchObject`, so `expect({a: new Number(1)}).toMatchObject({a: new Number(2)})` no longer passes.
