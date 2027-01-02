---
jest-haste-map: patch
---

Notice a file whose content changed while its modification time stayed the same, when its size changed. The crawlers and watch mode compared only the modification time, so such a file kept its old dependencies and haste name.
