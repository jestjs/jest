---
jest-worker: patch
---

Reject a call whose arguments cannot be sent to the worker, and give the worker its next call, instead of hanging or ending the process with an uncaught exception
