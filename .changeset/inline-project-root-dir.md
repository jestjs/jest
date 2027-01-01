---
jest-config: patch
---

Do not write `rootDir` into the objects in `projects`, so a config that is read again from another directory gets the right `rootDir`
