---
jest-runtime: patch
---

On Node 24.9+, run the CJS dependencies of an ESM graph without top-level await in the order Node runs them, where they ran in reverse discovery order
