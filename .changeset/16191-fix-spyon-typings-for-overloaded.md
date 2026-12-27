---
'@jest/expect-utils': patch
jest-mock: patch
_:
  pr: 16191
---

Fix `spyOn` typings for overloaded methods so `mockReturnValue`, `mockResolvedValue`, and `mockRejectedValue` (and their `*Once` variants) accept any overload's return or resolved value instead of collapsing to the last overload
