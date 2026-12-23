---
'@jest/expect-utils': patch
_:
  pr: 16651
---

Compare `Blob` and `File` objects by size and type (and name for `File`) in equality checks, so two different files no longer compare equal in the jsdom environment
