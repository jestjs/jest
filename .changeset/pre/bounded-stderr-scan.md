---
jest-worker: patch
---

Scan each chunk of a child process's stderr once for out of memory errors, instead of rescanning all of its output for every chunk
