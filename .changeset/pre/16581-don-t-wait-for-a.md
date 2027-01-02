---
jest-worker: patch
_:
  pr: 16581
---

Don't wait for a worker restarted by `workerIdleMemoryLimit` to start when ending it, so the run no longer ends with a force exit warning
