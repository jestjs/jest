---
jest-runtime: patch
---

Without `--experimental-vm-modules`, give the "Must use import" error only for a file that parses as an ES module, and also for top-level `await` inside an expression
