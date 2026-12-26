---
jest-environment-node: patch
---

Load the globals that Node implements with undici, such as `Request` and `Headers`, only when a test uses them
