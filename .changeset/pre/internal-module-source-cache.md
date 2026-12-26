---
jest-runtime: patch
jest-runner: patch
---

Keep the source of Jest's own modules for the life of the worker instead of reading it again in every test file, stop holding every module's source as both a buffer and a string, and stop reading the test file a second time
