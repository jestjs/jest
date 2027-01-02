---
jest-haste-map: patch
---

Make the `find` crawler skip `node_modules` and VCS directories instead of walking them, stop it from hanging when `find` prints many errors, and match file extensions case-sensitively like the Node `fs` crawler
