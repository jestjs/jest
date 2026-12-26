---
'@jest/expect-utils': patch
_:
  pr: 16622
---

Compare boxed `BigInt` and `Symbol` objects by the value they wrap, so `expect(Object(1n)).toEqual(Object(2n))` no longer passes
