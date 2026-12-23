---
jest-worker: patch
_:
  pr: 16488
---

Don't check memory usage or restart a child process worker when it exits after being told to end, which printed `Unable to check memory usage Error: write EPIPE` when `workerIdleMemoryLimit` is set
