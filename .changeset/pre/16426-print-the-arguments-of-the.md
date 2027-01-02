---
expect: patch
_:
  pr: 16426
---

Print the arguments of the received call, not its index, in the failure message of a negated `toHaveBeenCalledWith`, `toHaveBeenLastCalledWith` or `toHaveBeenNthCalledWith` on a mock that was called once
