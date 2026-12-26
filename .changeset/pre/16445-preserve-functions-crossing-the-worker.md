---
jest-worker: patch
_:
  pr: 16445
---

Preserve functions crossing the worker boundary as string references (e.g. `[Function foo]`) instead of dropping them silently, so values such as a failed matcher's `actual` and `expected` survive a run with `workerThreads: true`
