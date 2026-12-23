---
jest-runtime: patch
_:
  pr: 16505
---

Don't read a module's source from disk when its transform is already cached, instead of reading every module again in every test file
