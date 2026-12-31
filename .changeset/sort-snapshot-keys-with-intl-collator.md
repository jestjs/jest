---
'@jest/snapshot-utils': major
jest-util: patch
---

Sort the keys of a snapshot file with `Intl.Collator` instead of `natural-compare`. The keys of an existing snapshot file can change order the next time Jest writes it. A test that replaces `Intl` does not affect the sort
