---
jest-worker: patch
---

Stop running a task twice when a worker restarts because of `idleMemoryLimit`, or when the previous task of a worker thread ran out of retries. A restart because of `idleMemoryLimit` no longer counts towards the `maxRetries` of the next task
