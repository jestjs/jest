---
jest-worker: patch
_:
  pr: 16607
---

Strip the eval/print switch from the child's execArgv, so a pool started from `node -e` no longer makes every worker re-run the parent's script
