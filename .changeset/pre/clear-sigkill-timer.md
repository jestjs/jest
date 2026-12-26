---
jest-worker: patch
---

Stop delaying the exit of the parent process by 500 ms after a worker restarts because of `idleMemoryLimit`
